package com.inventory.batch;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.Version;
import com.inventory.common.BaseEntity;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.math.BigDecimal;
import java.time.LocalDate;

@Data
@EqualsAndHashCode(callSuper = true)
@TableName("batch")
public class Batch extends BaseEntity {

    private Long goodsId;
    private String batchNo;
    private LocalDate productionDate;
    private LocalDate expiryDate;
    private BigDecimal inboundQty;
    private BigDecimal currentQty;
    private String location;
    private String status;

    @Version
    private Integer version;
}
