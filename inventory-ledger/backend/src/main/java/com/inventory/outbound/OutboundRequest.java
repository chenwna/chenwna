package com.inventory.outbound;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.Version;
import com.inventory.common.BaseEntity;
import lombok.Data;
import lombok.EqualsAndHashCode;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Data
@EqualsAndHashCode(callSuper = true)
@TableName("outbound_request")
public class OutboundRequest extends BaseEntity {

    private String requestNo;
    private Long goodsId;
    private String goodsName;
    private BigDecimal mainQty;
    private BigDecimal minQty;
    private BigDecimal totalMainQty;
    private Integer conversionRate;
    private Long departmentId;
    private Long requesterId;
    private String requesterName;
    private LocalDateTime applyTime;
    private String reason;
    private String status;
    private String rejectReason;

    @Version
    private Integer version;
}
