package com.inventory.stock;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

import java.math.BigDecimal;
import java.util.List;

@Mapper
public interface StockMapper extends BaseMapper<Stock> {

    @Select("SELECT * FROM stock WHERE goods_id = #{goodsId} AND location = #{location} FOR UPDATE")
    Stock lockByGoodsAndLocation(@Param("goodsId") Long goodsId, @Param("location") String location);

    @Select("SELECT * FROM stock WHERE goods_id = #{goodsId} FOR UPDATE")
    List<Stock> lockByGoods(Long goodsId);

    @Select("SELECT COALESCE(SUM(qty), 0) FROM stock WHERE goods_id = #{goodsId}")
    BigDecimal sumByGoods(Long goodsId);

    @Select("SELECT COALESCE(SUM(qty), 0) FROM stock")
    BigDecimal sumAll();

    @Select("SELECT * FROM stock WHERE goods_id = #{goodsId} ORDER BY location ASC")
    List<Stock> listByGoods(Long goodsId);

    @Select("SELECT COALESCE(SUM(s.qty * g.unit_price), 0) FROM stock s JOIN goods g ON g.id = s.goods_id")
    BigDecimal totalValue();

    @Select("SELECT COUNT(DISTINCT goods_id) FROM stock WHERE qty > 0")
    long countGoodsWithStock();
}
