package com.hotel.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public class VerifyStayIdRequest {
    @NotBlank(message = "ID type is required.")
    @Size(max = 80)
    private String idDocType;

    @NotBlank(message = "ID number is required.")
    @Size(min = 4, max = 100, message = "ID number must be at least 4 characters.")
    private String idDocNumber;

    public VerifyStayIdRequest() {}

    public String getIdDocType() { return idDocType; }
    public void setIdDocType(String idDocType) { this.idDocType = idDocType; }

    public String getIdDocNumber() { return idDocNumber; }
    public void setIdDocNumber(String idDocNumber) { this.idDocNumber = idDocNumber; }
}
