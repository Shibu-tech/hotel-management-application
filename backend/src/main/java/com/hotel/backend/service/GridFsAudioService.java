package com.hotel.backend.service;

import com.hotel.backend.dto.ImageUploadResponse;
import com.hotel.backend.exception.ResourceNotFoundException;
import com.mongodb.BasicDBObject;
import com.mongodb.DBObject;
import com.mongodb.client.gridfs.model.GridFSFile;
import org.bson.types.ObjectId;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.gridfs.GridFsOperations;
import org.springframework.data.mongodb.gridfs.GridFsResource;
import org.springframework.data.mongodb.gridfs.GridFsTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
public class GridFsAudioService {

    public static final long MAX_BYTES = 2L * 1024L * 1024L;

    private static final Set<String> ALLOWED_MP3_TYPES = Set.of(
            "audio/mpeg",
            "audio/mp3",
            "audio/x-mpeg"
    );

    private static final Set<String> ALLOWED_WAV_TYPES = Set.of(
            "audio/wav",
            "audio/wave",
            "audio/x-wav",
            "audio/vnd.wave"
    );

    private final GridFsTemplate gridFsTemplate;
    private final GridFsOperations gridFsOperations;

    public GridFsAudioService(GridFsTemplate gridFsTemplate, GridFsOperations gridFsOperations) {
        this.gridFsTemplate = gridFsTemplate;
        this.gridFsOperations = gridFsOperations;
    }

    public ImageUploadResponse storeNotificationAudio(
            MultipartFile file,
            Long hotelId,
            String hotelSlug,
            String uploadedBy) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Audio file must not be empty.");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new IllegalArgumentException("Audio file size must not exceed 2 MB.");
        }

        String originalName = file.getOriginalFilename() != null ? file.getOriginalFilename().trim() : "";
        String lowerName = originalName.toLowerCase(Locale.ROOT);
        boolean isMp3Ext = lowerName.endsWith(".mp3");
        boolean isWavExt = lowerName.endsWith(".wav");
        if (!isMp3Ext && !isWavExt) {
            throw new IllegalArgumentException("Only MP3 (.mp3) and WAV (.wav) audio files are supported.");
        }

        String rawContentType = file.getContentType() != null
                ? file.getContentType().toLowerCase(Locale.ROOT).trim()
                : "";
        boolean genericOctet = rawContentType.isBlank() || "application/octet-stream".equals(rawContentType);
        if (isMp3Ext && !genericOctet && !ALLOWED_MP3_TYPES.contains(rawContentType)) {
            throw new IllegalArgumentException("Invalid MIME type for MP3 file.");
        }
        if (isWavExt && !genericOctet && !ALLOWED_WAV_TYPES.contains(rawContentType)) {
            throw new IllegalArgumentException("Invalid MIME type for WAV file.");
        }

        byte[] bytes = file.getBytes();
        if (bytes.length == 0 || bytes.length > MAX_BYTES) {
            throw new IllegalArgumentException("Audio file size must be between 1 byte and 2 MB.");
        }

        if (isMp3Ext && !looksLikeMp3(bytes)) {
            throw new IllegalArgumentException("File contents do not match a valid MP3 audio stream.");
        }
        if (isWavExt && !looksLikeWav(bytes)) {
            throw new IllegalArgumentException("File contents do not match a valid WAV audio file.");
        }

        String normalizedContentType = isMp3Ext ? "audio/mpeg" : "audio/wav";
        String safeName = originalName.isBlank()
                ? "custom-sound-" + UUID.randomUUID().toString().substring(0, 8) + (isMp3Ext ? ".mp3" : ".wav")
                : originalName.replaceAll("[^a-zA-Z0-9._-]", "_");

        DBObject metadata = new BasicDBObject();
        metadata.put("folder", "notification-sounds");
        metadata.put("hotelId", hotelId);
        metadata.put("contentType", normalizedContentType);
        if (uploadedBy != null && !uploadedBy.isBlank()) {
            metadata.put("uploadedBy", uploadedBy);
        }

        ObjectId fileId = gridFsTemplate.store(
                new ByteArrayInputStream(bytes),
                safeName,
                normalizedContentType,
                metadata
        );
        String id = fileId.toHexString();
        String url = "/api/hotels/" + hotelSlug + "/notification-sound/audio/" + id;
        return new ImageUploadResponse(id, url, safeName, normalizedContentType, bytes.length);
    }

    public GridFsResource loadAudioForHotel(String fileId, Long expectedHotelId) {
        if (fileId == null || !ObjectId.isValid(fileId) || expectedHotelId == null) {
            throw new ResourceNotFoundException("Notification sound not found.");
        }
        GridFSFile gridFSFile = gridFsTemplate.findOne(Query.query(Criteria.where("_id").is(new ObjectId(fileId))));
        if (gridFSFile == null || gridFSFile.getMetadata() == null) {
            throw new ResourceNotFoundException("Notification sound not found.");
        }
        Object metaHotelId = gridFSFile.getMetadata().get("hotelId");
        long ownerHotelId = metaHotelId instanceof Number n ? n.longValue() : -1L;
        if (ownerHotelId != expectedHotelId) {
            throw new ResourceNotFoundException("Notification sound not found for this hotel.");
        }
        return gridFsOperations.getResource(gridFSFile);
    }

    public void deleteAudioByUrl(String customSoundUrl, Long expectedHotelId) {
        if (customSoundUrl == null || customSoundUrl.isBlank() || expectedHotelId == null) {
            return;
        }
        int lastSlash = customSoundUrl.lastIndexOf('/');
        if (lastSlash < 0 || lastSlash == customSoundUrl.length() - 1) {
            return;
        }
        String fileId = customSoundUrl.substring(lastSlash + 1).trim();
        if (!ObjectId.isValid(fileId)) {
            return;
        }
        GridFSFile gridFSFile = gridFsTemplate.findOne(Query.query(Criteria.where("_id").is(new ObjectId(fileId))));
        if (gridFSFile != null && gridFSFile.getMetadata() != null) {
            Object metaHotelId = gridFSFile.getMetadata().get("hotelId");
            long ownerHotelId = metaHotelId instanceof Number n ? n.longValue() : -1L;
            if (ownerHotelId == expectedHotelId) {
                gridFsTemplate.delete(Query.query(Criteria.where("_id").is(new ObjectId(fileId))));
            }
        }
    }

    private boolean looksLikeMp3(byte[] b) {
        if (b.length < 4) return false;
        // ID3v2 header ("ID3")
        if (b[0] == 'I' && b[1] == 'D' && b[2] == '3') {
            return true;
        }
        // Raw MPEG audio frame sync (11 set bits: 0xFF followed by 0xE0..0xFF)
        return (b[0] & 0xFF) == 0xFF && (b[1] & 0xE0) == 0xE0;
    }

    private boolean looksLikeWav(byte[] b) {
        if (b.length < 12) return false;
        return b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'A' && b[10] == 'V' && b[11] == 'E';
    }
}
