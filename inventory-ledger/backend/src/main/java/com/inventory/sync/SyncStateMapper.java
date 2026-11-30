package com.inventory.sync;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface SyncStateMapper extends BaseMapper<SyncState> {

    @Select("SELECT version FROM sync_state WHERE id = 1")
    Long currentVersion();

    @Update("UPDATE sync_state SET version = version + 1, updated_at = CURRENT_TIMESTAMP WHERE id = 1")
    int bump();

    @Insert("INSERT INTO sync_state (id, version, updated_at) SELECT 1, 1, CURRENT_TIMESTAMP " +
            "WHERE NOT EXISTS (SELECT 1 FROM sync_state WHERE id = 1)")
    int ensureRow();
}
