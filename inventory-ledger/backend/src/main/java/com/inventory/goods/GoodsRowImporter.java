package com.inventory.goods;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * 每个导入行独立事务，失败行不影响已成功的行。
 */
@Service
@RequiredArgsConstructor
public class GoodsRowImporter {

    private final GoodsService goodsService;

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void importRow(GoodsService.GoodsForm form) {
        goodsService.create(form);
    }
}
