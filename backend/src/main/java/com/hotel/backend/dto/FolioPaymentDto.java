package com.hotel.backend.dto;

import com.hotel.backend.model.FolioPayment;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record FolioPaymentDto(
        Long id,
        String roomNumber,
        String stayRef,
        String itemLabel,
        BigDecimal amount,
        String paymentMethod,
        BigDecimal cashAmount,
        BigDecimal upiAmount,
        String upiTransactionId,
        String paidAtLabel,
        LocalDateTime createdAt
) {
    public static FolioPaymentDto fromEntity(FolioPayment p) {
        return new FolioPaymentDto(
                p.getId(),
                p.getRoomNumber(),
                p.getStayRef(),
                p.getItemLabel(),
                p.getAmount(),
                p.getPaymentMethod(),
                p.getCashAmount(),
                p.getUpiAmount(),
                p.getUpiTransactionId(),
                p.getPaidAtLabel(),
                p.getCreatedAt()
        );
    }

    public record PaymentItem(
            String label,
            BigDecimal amount
    ) {}

    public record RecordFolioPaymentRequest(
            String stayRef,
            List<PaymentItem> items,
            String paymentMethod,
            BigDecimal cashAmount,
            BigDecimal upiAmount,
            String upiTransactionId,
            String paidAtLabel,
            String nextFolioBalance
    ) {}
}
