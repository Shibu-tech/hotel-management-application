package com.hotel.backend.dto;

import java.util.List;

public class LostFoundOverviewResponse {
    private List<LostFoundItemDto> foundItems;
    private List<LostFoundClaimDto> claims;
    private List<GuestLostReportDto> lostReports;
    private long restrictedCount;

    public LostFoundOverviewResponse() {}

    public LostFoundOverviewResponse(
            List<LostFoundItemDto> foundItems,
            List<LostFoundClaimDto> claims,
            List<GuestLostReportDto> lostReports,
            long restrictedCount) {
        this.foundItems = foundItems;
        this.claims = claims;
        this.lostReports = lostReports;
        this.restrictedCount = restrictedCount;
    }

    public List<LostFoundItemDto> getFoundItems() { return foundItems; }
    public void setFoundItems(List<LostFoundItemDto> foundItems) { this.foundItems = foundItems; }

    public List<LostFoundClaimDto> getClaims() { return claims; }
    public void setClaims(List<LostFoundClaimDto> claims) { this.claims = claims; }

    public List<GuestLostReportDto> getLostReports() { return lostReports; }
    public void setLostReports(List<GuestLostReportDto> lostReports) { this.lostReports = lostReports; }

    public long getRestrictedCount() { return restrictedCount; }
    public void setRestrictedCount(long restrictedCount) { this.restrictedCount = restrictedCount; }
}
