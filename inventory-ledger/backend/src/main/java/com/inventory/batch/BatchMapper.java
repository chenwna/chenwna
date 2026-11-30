package com.inventory.batch;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Mapper
public interface BatchMapper extends BaseMapper<Batch> {

    @Select("SELECT * FROM batch WHERE id = #{id} FOR UPDATE")
    Batch selectForUpdate(Long id);

    @Select("SELECT * FROM batch WHERE goods_id = #{goodsId} AND current_qty > 0 " +
            "AND expiry_date > #{today} AND status NOT IN ('EXPIRED','SCRAPPED','VOID') " +
            "ORDER BY expiry_date ASC, id ASC FOR UPDATE")
    List<Batch> lockAvailableBatches(@Param("goodsId") Long goodsId, @Param("today") LocalDate today);

    @Select("SELECT * FROM batch WHERE goods_id = #{goodsId} AND current_qty > 0 " +
            "ORDER BY expiry_date ASC, id ASC FOR UPDATE")
    List<Batch> lockAllPositiveBatches(Long goodsId);

    @Select("SELECT * FROM batch WHERE goods_id = #{goodsId} AND location = #{location} AND current_qty > 0 " +
            "ORDER BY expiry_date ASC, id ASC FOR UPDATE")
    List<Batch> lockBatchesAtLocation(@Param("goodsId") Long goodsId, @Param("location") String location);

    @Select("SELECT COALESCE(SUM(current_qty), 0) FROM batch WHERE goods_id = #{goodsId}")
    BigDecimal sumCurrentQty(Long goodsId);

    @Select("SELECT COALESCE(SUM(current_qty), 0) FROM batch WHERE goods_id = #{goodsId} " +
            "AND expiry_date > #{today} AND status NOT IN ('EXPIRED','SCRAPPED','VOID')")
    BigDecimal sumAvailableQty(@Param("goodsId") Long goodsId, @Param("today") LocalDate today);

    @Select("SELECT COUNT(*) FROM batch WHERE goods_id = #{goodsId} AND current_qty > 0")
    long countPositiveBatches(Long goodsId);

    @Select("SELECT COUNT(*) FROM batch WHERE status = #{status}")
    long countByStatus(String status);

    @Select("SELECT * FROM batch WHERE goods_id = #{goodsId} AND batch_no = #{batchNo} " +
            "AND location = #{location} AND expiry_date = #{expiryDate} ORDER BY id LIMIT 1")
    Batch findMergeCandidate(@Param("goodsId") Long goodsId, @Param("batchNo") String batchNo,
                             @Param("location") String location, @Param("expiryDate") LocalDate expiryDate);

    @Select("SELECT * FROM batch WHERE goods_id = #{goodsId} AND batch_no = #{batchNo} ORDER BY id FOR UPDATE")
    List<Batch> lockByBatchNo(@Param("goodsId") Long goodsId, @Param("batchNo") String batchNo);

    @Select("SELECT * FROM batch WHERE goods_id = #{goodsId} ORDER BY expiry_date ASC, id ASC")
    List<Batch> listByGoods(Long goodsId);

    @Select("SELECT * FROM batch WHERE expiry_date <= #{threshold} AND current_qty > 0 " +
            "AND status NOT IN ('SCRAPPED','VOID') ORDER BY expiry_date ASC")
    List<Batch> listExpiringOrExpired(@Param("threshold") LocalDate threshold);
}
