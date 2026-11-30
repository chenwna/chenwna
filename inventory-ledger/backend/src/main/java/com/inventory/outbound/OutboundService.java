package com.inventory.outbound;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.extension.plugins.pagination.Page;
import com.inventory.batch.BatchMapper;
import com.inventory.common.BizException;
import com.inventory.common.PageResult;
import com.inventory.common.UnitUtils;
import com.inventory.department.Department;
import com.inventory.department.DepartmentMapper;
import com.inventory.goods.Goods;
import com.inventory.goods.GoodsMapper;
import com.inventory.log.OperationLogService;
import com.inventory.notification.NotificationService;
import com.inventory.security.SecurityUtils;
import com.inventory.security.UserPrincipal;
import com.inventory.stock.StockMapper;
import com.inventory.sync.SyncVersionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;

@Service
@RequiredArgsConstructor
public class OutboundService {

    private static final DateTimeFormatter NO_FORMAT = DateTimeFormatter.ofPattern("yyyyMMddHHmmss");

    private final OutboundRequestMapper requestMapper;
    private final GoodsMapper goodsMapper;
    private final BatchMapper batchMapper;
    private final StockMapper stockMapper;
    private final DepartmentMapper departmentMapper;
    private final NotificationService notificationService;
    private final OperationLogService logService;
    private final SyncVersionService syncVersionService;

    public record OutboundForm(Long goodsId, BigDecimal mainQty, BigDecimal minQty, Long departmentId,
                               String reason, Integer version) {
    }

    public record OutboundView(Long id, String requestNo, Long goodsId, String goodsName,
                               BigDecimal mainQty, BigDecimal minQty, BigDecimal totalMainQty,
                               Integer conversionRate, String displayTotal, String mainUnit, String minUnit,
                               Long departmentId, String departmentName, Long requesterId, String requesterName,
                               LocalDateTime applyTime, String reason, String status, String rejectReason,
                               Integer version, LocalDateTime createdAt, LocalDateTime updatedAt,
                               BigDecimal availableQty, String availableDisplay) {
    }

    @Transactional
    public OutboundRequest create(OutboundForm form) {
        UserPrincipal principal = SecurityUtils.principal();
        Goods goods = requireGoods(form.goodsId());
        if (!"IN_STOCK".equals(goods.getStatus())) {
            throw BizException.unprocessable("货物当前状态为不可出库，请先恢复为在库状态");
        }
        BigDecimal mainQty = form.mainQty() == null ? BigDecimal.ZERO : form.mainQty();
        BigDecimal minQty = form.minQty() == null ? BigDecimal.ZERO : form.minQty();
        BigDecimal total = UnitUtils.total(mainQty, minQty, goods.getConversionRate());
        if (total.signum() <= 0) {
            throw BizException.badRequest("出库数量必须大于 0");
        }
        Long departmentId = form.departmentId() == null ? principal.departmentId() : form.departmentId();
        if (departmentId == null) {
            throw BizException.badRequest("领用部门不能为空");
        }
        Department department = departmentMapper.selectById(departmentId);
        if (department == null) {
            throw BizException.unprocessable("领用部门不存在");
        }
        OutboundRequest request = new OutboundRequest();
        request.setRequestNo("OB" + LocalDateTime.now().format(NO_FORMAT)
                + String.format("%04d", ThreadLocalRandom.current().nextInt(10000)));
        request.setGoodsId(goods.getId());
        request.setGoodsName(goods.getName());
        request.setMainQty(mainQty.setScale(UnitUtils.SCALE, RoundingMode.HALF_UP));
        request.setMinQty(minQty.setScale(UnitUtils.SCALE, RoundingMode.HALF_UP));
        request.setTotalMainQty(total);
        request.setConversionRate(goods.getConversionRate());
        request.setDepartmentId(departmentId);
        request.setRequesterId(principal.id());
        request.setRequesterName(principal.displayName());
        request.setReason(form.reason());
        request.setStatus("DRAFT");
        request.setVersion(0);
        requestMapper.insert(request);
        syncVersionService.bump();
        logService.record("CREATE", "OUTBOUND_REQUEST",
                "创建出库申请：" + request.getRequestNo() + "，货物 " + goods.getName()
                        + "，数量 " + UnitUtils.display(total, goods.getMainUnit(), goods.getMinUnit(),
                        goods.getConversionRate()));
        return request;
    }

    @Transactional
    public OutboundRequest update(Long id, OutboundForm form) {
        OutboundRequest request = requestMapper.selectById(id);
        requireOwnerOrAdmin(request);
        if (!"DRAFT".equals(request.getStatus())) {
            throw BizException.unprocessable("仅草稿状态可修改；待审核申请请先撤回");
        }
        if (form.version() != null && !form.version().equals(request.getVersion())) {
            throw BizException.conflict("申请已被其他设备修改，请刷新后重试",
                    Map.of("serverVersion", SyncVersionService.format(syncVersionService.currentVersion())));
        }
        Goods goods = requireGoods(form.goodsId() == null ? request.getGoodsId() : form.goodsId());
        if (!"IN_STOCK".equals(goods.getStatus())) {
            throw BizException.unprocessable("货物当前状态为不可出库");
        }
        BigDecimal mainQty = form.mainQty() == null ? BigDecimal.ZERO : form.mainQty();
        BigDecimal minQty = form.minQty() == null ? BigDecimal.ZERO : form.minQty();
        BigDecimal total = UnitUtils.total(mainQty, minQty, goods.getConversionRate());
        if (total.signum() <= 0) {
            throw BizException.badRequest("出库数量必须大于 0");
        }
        Long departmentId = form.departmentId() == null ? request.getDepartmentId() : form.departmentId();
        if (departmentMapper.selectById(departmentId) == null) {
            throw BizException.unprocessable("领用部门不存在");
        }
        request.setGoodsId(goods.getId());
        request.setGoodsName(goods.getName());
        request.setMainQty(mainQty.setScale(UnitUtils.SCALE, RoundingMode.HALF_UP));
        request.setMinQty(minQty.setScale(UnitUtils.SCALE, RoundingMode.HALF_UP));
        request.setTotalMainQty(total);
        request.setConversionRate(goods.getConversionRate());
        request.setDepartmentId(departmentId);
        request.setReason(form.reason());
        int updated = requestMapper.updateById(request);
        if (updated == 0) {
            throw BizException.conflict("申请已被其他设备修改，请刷新后重试", null);
        }
        syncVersionService.bump();
        logService.record("UPDATE", "OUTBOUND_REQUEST", "修改出库申请：" + request.getRequestNo());
        return request;
    }

    @Transactional
    public OutboundRequest submit(Long id) {
        OutboundRequest request = requestMapper.selectForUpdate(id);
        requireOwnerOrAdmin(request);
        if (!List.of("DRAFT", "REJECTED").contains(request.getStatus())) {
            throw BizException.unprocessable("当前状态不允许提交");
        }
        Goods goods = requireGoods(request.getGoodsId());
        if (!"IN_STOCK".equals(goods.getStatus())) {
            throw BizException.unprocessable("货物当前状态为不可出库");
        }
        BigDecimal available = availableQty(goods.getId());
        if (available.signum() == 0) {
            BigDecimal totalStock = stockMapper.sumByGoods(goods.getId());
            if (totalStock != null && totalStock.signum() > 0) {
                throw BizException.unprocessable("该货物仅有已过期批次，禁止出库");
            }
        }
        // 可用库存不足时允许提交（库存可能在此期间变化），由管理员审核时严格校验并返回差额。
        request.setStatus("PENDING");
        request.setApplyTime(LocalDateTime.now());
        request.setRejectReason(null);
        requestMapper.updateById(request);
        syncVersionService.bump();
        notificationService.createForAdmins("OUTBOUND_SUBMITTED", "新的出库申请",
                request.getRequesterName() + " 申请出库《" + goods.getName() + "》"
                        + UnitUtils.display(request.getTotalMainQty(), goods.getMainUnit(),
                        goods.getMinUnit(), goods.getConversionRate()) + "，请及时审核。",
                "OUTBOUND", request.getId());
        logService.record("SUBMIT", "OUTBOUND_REQUEST", "提交出库申请：" + request.getRequestNo());
        return request;
    }

    @Transactional
    public OutboundRequest withdraw(Long id) {
        OutboundRequest request = requestMapper.selectForUpdate(id);
        requireOwnerOrAdmin(request);
        if (!"PENDING".equals(request.getStatus())) {
            throw BizException.unprocessable("仅待审核申请可撤回");
        }
        request.setStatus("DRAFT");
        requestMapper.updateById(request);
        syncVersionService.bump();
        logService.record("WITHDRAW", "OUTBOUND_REQUEST", "撤回出库申请：" + request.getRequestNo());
        return request;
    }

    @Transactional
    public OutboundRequest cancel(Long id) {
        OutboundRequest request = requestMapper.selectForUpdate(id);
        requireOwnerOrAdmin(request);
        if ("APPROVED".equals(request.getStatus())) {
            throw BizException.unprocessable("已批准申请不可取消");
        }
        if ("CANCELLED".equals(request.getStatus())) {
            return request;
        }
        request.setStatus("CANCELLED");
        requestMapper.updateById(request);
        syncVersionService.bump();
        logService.record("CANCEL", "OUTBOUND_REQUEST", "取消出库申请：" + request.getRequestNo());
        return request;
    }

    public PageResult<OutboundView> page(String status, String keyword, Long requesterId, long page, long size) {
        UserPrincipal principal = SecurityUtils.principal();
        LambdaQueryWrapper<OutboundRequest> wrapper = new LambdaQueryWrapper<>();
        if (!principal.isAdmin()) {
            wrapper.eq(OutboundRequest::getRequesterId, principal.id());
        } else if (requesterId != null) {
            wrapper.eq(OutboundRequest::getRequesterId, requesterId);
        }
        if (StringUtils.hasText(status)) {
            wrapper.eq(OutboundRequest::getStatus, status.trim().toUpperCase());
        }
        if (StringUtils.hasText(keyword)) {
            wrapper.and(w -> w.like(OutboundRequest::getGoodsName, keyword.trim())
                    .or().like(OutboundRequest::getRequestNo, keyword.trim())
                    .or().like(OutboundRequest::getRequesterName, keyword.trim()));
        }
        wrapper.orderByDesc(OutboundRequest::getCreatedAt);
        Page<OutboundRequest> result = requestMapper.selectPage(
                new Page<>(Math.max(1, page), Math.min(100, Math.max(1, size))), wrapper);
        Map<Long, String> departmentNames = new LinkedHashMap<>();
        departmentMapper.selectList(null).forEach(d -> departmentNames.put(d.getId(), d.getName()));
        List<OutboundView> views = result.getRecords().stream()
                .map(request -> toView(request, departmentNames))
                .toList();
        return new PageResult<>(views, result.getTotal(), result.getCurrent(), result.getSize());
    }

    public OutboundView get(Long id) {
        OutboundRequest request = requestMapper.selectById(id);
        requireOwnerOrAdmin(request);
        Map<Long, String> departmentNames = new LinkedHashMap<>();
        departmentMapper.selectList(null).forEach(d -> departmentNames.put(d.getId(), d.getName()));
        return toView(request, departmentNames);
    }

    public OutboundView toView(OutboundRequest request, Map<Long, String> departmentNames) {
        Goods goods = goodsMapper.selectById(request.getGoodsId());
        BigDecimal available = goods == null ? BigDecimal.ZERO : availableQty(goods.getId());
        return new OutboundView(request.getId(), request.getRequestNo(), request.getGoodsId(),
                request.getGoodsName(), request.getMainQty(), request.getMinQty(), request.getTotalMainQty(),
                request.getConversionRate(),
                goods == null ? null : UnitUtils.display(request.getTotalMainQty(), goods.getMainUnit(),
                        goods.getMinUnit(), goods.getConversionRate()),
                goods == null ? null : goods.getMainUnit(), goods == null ? null : goods.getMinUnit(),
                request.getDepartmentId(), departmentNames.get(request.getDepartmentId()),
                request.getRequesterId(), request.getRequesterName(), request.getApplyTime(),
                request.getReason(), request.getStatus(), request.getRejectReason(), request.getVersion(),
                request.getCreatedAt(), request.getUpdatedAt(), available,
                goods == null ? null : UnitUtils.display(available, goods.getMainUnit(), goods.getMinUnit(),
                        goods.getConversionRate()));
    }

    public BigDecimal availableQty(Long goodsId) {
        BigDecimal value = batchMapper.sumAvailableQty(goodsId, LocalDate.now());
        return value == null ? BigDecimal.ZERO.setScale(UnitUtils.SCALE) : value;
    }

    private Goods requireGoods(Long goodsId) {
        if (goodsId == null) {
            throw BizException.badRequest("货物不能为空");
        }
        Goods goods = goodsMapper.selectById(goodsId);
        if (goods == null) {
            throw BizException.unprocessable("货物不存在");
        }
        return goods;
    }

    private void requireOwnerOrAdmin(OutboundRequest request) {
        if (request == null) {
            throw BizException.notFound("出库申请不存在");
        }
        UserPrincipal principal = SecurityUtils.principal();
        if (!principal.isAdmin() && !principal.id().equals(request.getRequesterId())) {
            throw BizException.forbidden("只能操作自己的出库申请");
        }
    }
}
