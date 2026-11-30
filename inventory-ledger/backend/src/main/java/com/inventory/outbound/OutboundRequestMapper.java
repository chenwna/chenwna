package com.inventory.outbound;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface OutboundRequestMapper extends BaseMapper<OutboundRequest> {

    @Select("SELECT * FROM outbound_request WHERE id = #{id} FOR UPDATE")
    OutboundRequest selectForUpdate(Long id);

    @Select("SELECT COUNT(*) FROM outbound_request WHERE status = 'PENDING'")
    long countPending();

    @Select("SELECT COUNT(*) FROM outbound_request WHERE status = 'PENDING' AND requester_id = #{userId}")
    long countPendingByUser(Long userId);
}
