package com.inventory.goods;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.Version;
import com.inventory.common.BaseEntity;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.math.BigDecimal;
import java.time.LocalDate;

@Data
@EqualsAndHashCode(callSuper = true)
@TableName("goods")
public class Goods extends BaseEntity {

    private String sku;
    private String barcode;
    private String name;
    private Long departmentId;
    private String spec;
    private String mainUnit;
    private String minUnit;
    private Integer conversionRate;
    private String location;
    private BigDecimal unitPrice;
    private String supplier;
    private LocalDate inboundDate;
    private Integer shelfLifeDays;
    private String status;

    @Version
    private Integer version;
}
