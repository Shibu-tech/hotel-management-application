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
import java.util.Base64;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
public class GridFsImageService {

    private static final long MAX_BYTES = 10L * 1024L * 1024L;
    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
            "image/jpeg",
            "image/jpg",
            "image/png",
            "image/webp",
            "image/gif"
    );

    private final GridFsTemplate gridFsTemplate;
    private final GridFsOperations gridFsOperations;

    public GridFsImageService(GridFsTemplate gridFsTemplate, GridFsOperations gridFsOperations) {
        this.gridFsTemplate = gridFsTemplate;
        this.gridFsOperations = gridFsOperations;
    }

    public ImageUploadResponse storeImage(MultipartFile file, String folder, String uploadedBy) throws IOException {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Image file must not be empty.");
        }
        if (file.getSize() > MAX_BYTES) {
            throw new IllegalArgumentException("Image size must not exceed 10 MB.");
        }

        String contentType = file.getContentType() != null
                ? file.getContentType().toLowerCase(Locale.ROOT)
                : "application/octet-stream";
        if (!ALLOWED_CONTENT_TYPES.contains(contentType)) {
            throw new IllegalArgumentException("Unsupported image type. Allowed: JPEG, PNG, WebP, GIF.");
        }

        String originalName = file.getOriginalFilename();
        String safeName = (originalName != null && !originalName.isBlank())
                ? originalName.replaceAll("[^a-zA-Z0-9._-]", "_")
                : "image-" + UUID.randomUUID().toString().substring(0, 8);

        DBObject metadata = new BasicDBObject();
        metadata.put("folder", folder != null && !folder.isBlank() ? folder.trim() : "general");
        if (uploadedBy != null && !uploadedBy.isBlank()) {
            metadata.put("uploadedBy", uploadedBy);
        }
        metadata.put("contentType", contentType);

        ObjectId fileId = gridFsTemplate.store(file.getInputStream(), safeName, contentType, metadata);
        String id = fileId.toHexString();
        return new ImageUploadResponse(id, "/api/images/" + id, safeName, contentType, file.getSize());
    }

    public ImageUploadResponse storeBase64Image(String dataUrl, String prefix, String uploadedBy) {
        if (dataUrl == null || !dataUrl.startsWith("data:image/")) {
            throw new IllegalArgumentException("Invalid base64 image data URL.");
        }
        int commaIdx = dataUrl.indexOf(',');
        if (commaIdx < 0) {
            throw new IllegalArgumentException("Malformed data URL.");
        }
        String header = dataUrl.substring(5, commaIdx); // e.g. image/jpeg;base64
        String[] headerParts = header.split(";");
        String contentType = headerParts[0].toLowerCase(Locale.ROOT);
        if (!ALLOWED_CONTENT_TYPES.contains(contentType)) {
            throw new IllegalArgumentException("Unsupported base64 image type: " + contentType);
        }

        byte[] bytes = Base64.getDecoder().decode(dataUrl.substring(commaIdx + 1));
        if (bytes.length > MAX_BYTES) {
            throw new IllegalArgumentException("Image size must not exceed 10 MB.");
        }

        String ext = switch (contentType) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            case "image/gif" -> ".gif";
            default -> ".jpg";
        };
        String filename = (prefix != null && !prefix.isBlank() ? prefix : "upload") + "-"
                + UUID.randomUUID().toString().substring(0, 8) + ext;

        DBObject metadata = new BasicDBObject();
        metadata.put("folder", "base64-offload");
        if (uploadedBy != null && !uploadedBy.isBlank()) {
            metadata.put("uploadedBy", uploadedBy);
        }
        metadata.put("contentType", contentType);

        ObjectId fileId = gridFsTemplate.store(new ByteArrayInputStream(bytes), filename, contentType, metadata);
        String id = fileId.toHexString();
        return new ImageUploadResponse(id, "/api/images/" + id, filename, contentType, bytes.length);
    }

    public GridFsResource loadImage(String id) {
        if (id == null || !ObjectId.isValid(id)) {
            throw new ResourceNotFoundException("Image not found with id: " + id);
        }
        GridFSFile gridFSFile = gridFsTemplate.findOne(Query.query(Criteria.where("_id").is(new ObjectId(id))));
        if (gridFSFile == null) {
            throw new ResourceNotFoundException("Image not found with id: " + id);
        }
        return gridFsOperations.getResource(gridFSFile);
    }
}
