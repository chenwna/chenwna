package com.inventory.stock;

import com.inventory.batch.BatchMapper;
import com.inventory.common.BizException;
import com.inventory.common.UnitUtils;
import com.inventory.goods.Goods;
import com.inventory.security.SecurityUtils;
import com.inventory.security.UserPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;

@Service
@RequiredArgsConstructor
public class StockService {

    private final StockMapper stockMapper;
    private final BatchMapper batchMapper;
    private final StockFlowMapper flowMapper;

    public BigDecimal totalQty(Long goodsId) {
        BigDecimal value = stockMapper.sumByGoods(goodsId);
        return value == null ? UnitUtils.zero() : value;
    }

    public BigDecimal availableQty(Long goodsId) {
        BigDecimal value = batchMapper.sumAvailableQty(goodsId, LocalDate.now());
        return value == null ? UnitUtils.zero() : value;
    }

    public Stock lockStock(Long goodsId, String location) {
        return stockMapper.lockByGoodsAndLocation(goodsId, location);
    }

    /**
     * 增减库位库存；delta 为负时禁止负库存。
     */
    public BigDecimal adjustStock(Long goodsId, String location, BigDecimal delta) {
        BigDecimal change = UnitUtils.scale(delta);
        Stock stock = stockMapper.lockByGoodsAndLocation(goodsId, location);
        if (stock == null) {
            if (change.signum() < 0) {
                throw BizException.unprocessable("库位 " + location + " 库存不足");
            }
            stock = new Stock();
            stock.setGoodsId(goodsId);
            stock.setLocation(location);
            stock.setQty(change);
            stock.setVersion(0);
            stockMapper.insert(stock);
            return stock.getQty();
        }
        BigDecimal next = stock.getQty().add(change).setScale(UnitUtils.SCALE, RoundingMode.HALF_UP);
        if (next.signum() < 0) {
            throw BizException.unprocessable("库位 " + location + " 库存不足，禁止负库存");
        }
        stock.setQty(next);
        int updated = stockMapper.updateById(stock);
        if (updated == 0) {
            throw BizException.conflict("库存已被其他操作修改，请重试", null);
        }
        return next;
    }

    public StockFlow recordFlow(String bizType, Long bizId, Goods goods, BigDecimal beforeQty,
                                BigDecimal afterQty, BigDecimal changeQty, String batchNo,
                                String location, String reason) {
        UserPrincipal principal = SecurityUtils.principalOrNull();
        StockFlow flow = new StockFlow();
        flow.setBizType(bizType);
        flow.setBizId(bizId);
        flow.setGoodsId(goods.getId());
        flow.setGoodsName(goods.getName());
        flow.setMainUnit(goods.getMainUnit());
        flow.setBeforeQty(UnitUtils.scale(beforeQty));
        flow.setAfterQty(UnitUtils.scale(afterQty));
        flow.setChangeQty(UnitUtils.scale(changeQty));
        flow.setBatchNo(batchNo);
        flow.setLocation(location);
        flow.setOperatorId(principal == null ? null : principal.id());
        flow.setOperatorName(principal == null ? "system" : principal.displayName());
        flow.setReason(reason);
        flowMapper.insert(flow);
        return flow;
    }
}
