package com.livefolio.backend.service;

public record SyncResult(boolean success, int added, int updated, String message) {
}
