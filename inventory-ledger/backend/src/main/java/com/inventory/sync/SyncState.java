package com.inventory.sync;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@TableName("sync_state")
public class SyncState {

    @TableId(type = IdType.INPUT)
    private Integer id;
    private Long version;
    private LocalDateTime updatedAt;
}
