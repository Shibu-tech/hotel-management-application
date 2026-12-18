package com.hotel.backend.model;

/**
 * Dual-mode spa pricing configuration controlled by the General Manager:
 * - UNIFORM: Single standard price applies across every room & room type in the hotel.
 * - ROOM_TYPE_SPECIFIC: Custom per-room-type add-on pricing (e.g. Standard, Deluxe, Suite).
 */
public enum SpaPricingMode {
    UNIFORM,
    ROOM_TYPE_SPECIFIC
}
