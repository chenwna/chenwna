package com.inventory.common;

import com.fasterxml.jackson.databind.annotation.JsonSerialize;

import java.util.List;

public record PageResult<T>(
        List<T> records,
        @JsonSerialize(using = PlainLongSerializer.class) long total,
        @JsonSerialize(using = PlainLongSerializer.class) long page,
        @JsonSerialize(using = PlainLongSerializer.class) long size) {
}
