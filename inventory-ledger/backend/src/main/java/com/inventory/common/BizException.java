package com.inventory.common;

import org.springframework.http.HttpStatus;

/**
 * 业务异常：携带 HTTP 状态码与可选的冲突数据。
 */
public class BizException extends RuntimeException {

    private final HttpStatus status;
    private final transient Object data;

    public BizException(HttpStatus status, String message) {
        this(status, message, null);
    }

    public BizException(HttpStatus status, String message, Object data) {
        super(message);
        this.status = status;
        this.data = data;
    }

    public static BizException badRequest(String message) {
        return new BizException(HttpStatus.BAD_REQUEST, message);
    }

    public static BizException unauthorized(String message) {
        return new BizException(HttpStatus.UNAUTHORIZED, message);
    }

    public static BizException forbidden(String message) {
        return new BizException(HttpStatus.FORBIDDEN, message);
    }

    public static BizException notFound(String message) {
        return new BizException(HttpStatus.NOT_FOUND, message);
    }

    public static BizException conflict(String message, Object data) {
        return new BizException(HttpStatus.CONFLICT, message, data);
    }

    public static BizException unprocessable(String message) {
        return new BizException(HttpStatus.UNPROCESSABLE_ENTITY, message);
    }

    public HttpStatus getStatus() {
        return status;
    }

    public Object getData() {
        return data;
    }
}
