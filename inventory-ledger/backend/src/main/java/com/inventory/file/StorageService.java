package com.inventory.file;

import org.springframework.web.multipart.MultipartFile;

public interface StorageService {

    /**
     * 保存图片并返回可公开访问的 URL。
     */
    String saveImage(MultipartFile file);
}
