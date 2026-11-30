package com.inventory.file;

import com.inventory.common.ApiResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/files")
@RequiredArgsConstructor
public class FileController {

    private final StorageService storageService;

    @PostMapping("/upload")
    @PreAuthorize("hasRole('ADMIN')")
    public ApiResponse<Map<String, String>> upload(@RequestPart("file") MultipartFile file) {
        String url = storageService.saveImage(file);
        Map<String, String> data = new LinkedHashMap<>();
        data.put("url", url);
        data.put("name", file.getOriginalFilename());
        return ApiResponse.ok(data);
    }
}
