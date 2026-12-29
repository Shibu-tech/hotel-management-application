package com.hotel.backend.dto;

public class GuestSessionResponse {

    private Long hotelId;
    private String hotelName;
    private String hotelSlug;
    private String hotelLogo;
    private String roomNumber;
    private String roomType;
    private String guestName;
    private String guestEmail;
    private String guestPhone;
    private String checkInDate;
    private String checkOutDate;
    private String bookingRef;
    private boolean vip;
    private String redirectUrl;
    private String folioBalance;
    private boolean earlyCheckIn;
    private java.math.BigDecimal earlyCheckInFee;
    private String idDocType;
    private String idDocNumber;
    private java.math.BigDecimal roomPrice;
    private Integer nights;
    private java.math.BigDecimal stayTariff;

    public GuestSessionResponse() {}

    public GuestSessionResponse(
            Long hotelId, String hotelName, String hotelSlug, String roomNumber, String roomType,
            String guestName, String guestEmail, String guestPhone, String checkInDate,
            String checkOutDate, String bookingRef, boolean vip, String redirectUrl,
            String folioBalance, boolean earlyCheckIn, java.math.BigDecimal earlyCheckInFee) {
        this(hotelId, hotelName, hotelSlug, roomNumber, roomType, guestName, guestEmail, guestPhone,
                checkInDate, checkOutDate, bookingRef, vip, redirectUrl, folioBalance, earlyCheckIn,
                earlyCheckInFee, null, null, null, null, null);
    }

    public GuestSessionResponse(
            Long hotelId, String hotelName, String hotelSlug, String roomNumber, String roomType,
            String guestName, String guestEmail, String guestPhone, String checkInDate,
            String checkOutDate, String bookingRef, boolean vip, String redirectUrl,
            String folioBalance, boolean earlyCheckIn, java.math.BigDecimal earlyCheckInFee,
            String idDocType, String idDocNumber, java.math.BigDecimal roomPrice,
            Integer nights, java.math.BigDecimal stayTariff) {
        this.hotelId = hotelId;
        this.hotelName = hotelName;
        this.hotelSlug = hotelSlug;
        this.roomNumber = roomNumber;
        this.roomType = roomType;
        this.guestName = guestName;
        this.guestEmail = guestEmail;
        this.guestPhone = guestPhone;
        this.checkInDate = checkInDate;
        this.checkOutDate = checkOutDate;
        this.bookingRef = bookingRef;
        this.vip = vip;
        this.redirectUrl = redirectUrl;
        this.folioBalance = folioBalance;
        this.earlyCheckIn = earlyCheckIn;
        this.earlyCheckInFee = earlyCheckInFee;
        this.idDocType = idDocType;
        this.idDocNumber = idDocNumber;
        this.roomPrice = roomPrice;
        this.nights = nights;
        this.stayTariff = stayTariff;
    }

    public static Builder builder() { return new Builder(); }

    public static class Builder {
        private Long hotelId;
        private String hotelName;
        private String hotelSlug;
        private String hotelLogo;
        private String roomNumber;
        private String roomType;
        private String guestName;
        private String guestEmail;
        private String guestPhone;
        private String checkInDate;
        private String checkOutDate;
        private String bookingRef;
        private boolean vip;
        private String redirectUrl;
        private String folioBalance;
        private boolean earlyCheckIn;
        private java.math.BigDecimal earlyCheckInFee;
        private String idDocType;
        private String idDocNumber;
        private java.math.BigDecimal roomPrice;
        private Integer nights;
        private java.math.BigDecimal stayTariff;

        public Builder hotelId(Long hotelId) { this.hotelId = hotelId; return this; }
        public Builder hotelName(String hotelName) { this.hotelName = hotelName; return this; }
        public Builder hotelSlug(String hotelSlug) { this.hotelSlug = hotelSlug; return this; }
        public Builder hotelLogo(String hotelLogo) { this.hotelLogo = hotelLogo; return this; }
        public Builder roomNumber(String roomNumber) { this.roomNumber = roomNumber; return this; }
        public Builder roomType(String roomType) { this.roomType = roomType; return this; }
        public Builder guestName(String guestName) { this.guestName = guestName; return this; }
        public Builder guestEmail(String guestEmail) { this.guestEmail = guestEmail; return this; }
        public Builder guestPhone(String guestPhone) { this.guestPhone = guestPhone; return this; }
        public Builder checkInDate(String checkInDate) { this.checkInDate = checkInDate; return this; }
        public Builder checkOutDate(String checkOutDate) { this.checkOutDate = checkOutDate; return this; }
        public Builder bookingRef(String bookingRef) { this.bookingRef = bookingRef; return this; }
        public Builder vip(boolean vip) { this.vip = vip; return this; }
        public Builder redirectUrl(String redirectUrl) { this.redirectUrl = redirectUrl; return this; }
        public Builder folioBalance(String folioBalance) { this.folioBalance = folioBalance; return this; }
        public Builder earlyCheckIn(boolean earlyCheckIn) { this.earlyCheckIn = earlyCheckIn; return this; }
        public Builder earlyCheckInFee(java.math.BigDecimal earlyCheckInFee) { this.earlyCheckInFee = earlyCheckInFee; return this; }
        public Builder idDocType(String idDocType) { this.idDocType = idDocType; return this; }
        public Builder idDocNumber(String idDocNumber) { this.idDocNumber = idDocNumber; return this; }
        public Builder roomPrice(java.math.BigDecimal roomPrice) { this.roomPrice = roomPrice; return this; }
        public Builder nights(Integer nights) { this.nights = nights; return this; }
        public Builder stayTariff(java.math.BigDecimal stayTariff) { this.stayTariff = stayTariff; return this; }

        public GuestSessionResponse build() {
            GuestSessionResponse response = new GuestSessionResponse(hotelId, hotelName, hotelSlug, roomNumber, roomType,
                    guestName, guestEmail, guestPhone, checkInDate, checkOutDate, bookingRef, vip, redirectUrl,
                    folioBalance, earlyCheckIn, earlyCheckInFee, idDocType, idDocNumber, roomPrice, nights, stayTariff);
            response.setHotelLogo(hotelLogo);
            return response;
        }
    }

    public Long getHotelId() { return hotelId; }
    public void setHotelId(Long hotelId) { this.hotelId = hotelId; }

    public String getHotelName() { return hotelName; }
    public void setHotelName(String hotelName) { this.hotelName = hotelName; }

    public String getHotelSlug() { return hotelSlug; }
    public void setHotelSlug(String hotelSlug) { this.hotelSlug = hotelSlug; }

    public String getHotelLogo() { return hotelLogo; }
    public void setHotelLogo(String hotelLogo) { this.hotelLogo = hotelLogo; }

    public String getRoomNumber() { return roomNumber; }
    public void setRoomNumber(String roomNumber) { this.roomNumber = roomNumber; }

    public String getRoomType() { return roomType; }
    public void setRoomType(String roomType) { this.roomType = roomType; }

    public String getGuestName() { return guestName; }
    public void setGuestName(String guestName) { this.guestName = guestName; }

    public String getGuestEmail() { return guestEmail; }
    public void setGuestEmail(String guestEmail) { this.guestEmail = guestEmail; }

    public String getGuestPhone() { return guestPhone; }
    public void setGuestPhone(String guestPhone) { this.guestPhone = guestPhone; }

    public String getCheckInDate() { return checkInDate; }
    public void setCheckInDate(String checkInDate) { this.checkInDate = checkInDate; }

    public String getCheckOutDate() { return checkOutDate; }
    public void setCheckOutDate(String checkOutDate) { this.checkOutDate = checkOutDate; }

    public String getBookingRef() { return bookingRef; }
    public void setBookingRef(String bookingRef) { this.bookingRef = bookingRef; }

    public boolean isVip() { return vip; }
    public void setVip(boolean vip) { this.vip = vip; }

    public String getRedirectUrl() { return redirectUrl; }
    public void setRedirectUrl(String redirectUrl) { this.redirectUrl = redirectUrl; }

    public String getFolioBalance() { return folioBalance; }
    public void setFolioBalance(String folioBalance) { this.folioBalance = folioBalance; }

    public boolean isEarlyCheckIn() { return earlyCheckIn; }
    public void setEarlyCheckIn(boolean earlyCheckIn) { this.earlyCheckIn = earlyCheckIn; }

    public java.math.BigDecimal getEarlyCheckInFee() { return earlyCheckInFee; }
    public void setEarlyCheckInFee(java.math.BigDecimal earlyCheckInFee) { this.earlyCheckInFee = earlyCheckInFee; }

    public String getIdDocType() { return idDocType; }
    public void setIdDocType(String idDocType) { this.idDocType = idDocType; }

    public String getIdDocNumber() { return idDocNumber; }
    public void setIdDocNumber(String idDocNumber) { this.idDocNumber = idDocNumber; }

    public java.math.BigDecimal getRoomPrice() { return roomPrice; }
    public void setRoomPrice(java.math.BigDecimal roomPrice) { this.roomPrice = roomPrice; }

    public Integer getNights() { return nights; }
    public void setNights(Integer nights) { this.nights = nights; }

    public java.math.BigDecimal getStayTariff() { return stayTariff; }
    public void setStayTariff(java.math.BigDecimal stayTariff) { this.stayTariff = stayTariff; }
}
