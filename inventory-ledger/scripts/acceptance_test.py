#!/usr/bin/env python3
"""
库存管理台账系统 · 14 项验收脚本
前置条件：后端运行在 BASE_URL（默认 http://127.0.0.1:18080），数据库为全新种子数据。
"""
import json
import os
import sys

import requests

BASE = os.getenv("BASE_URL", "http://127.0.0.1:18080")
PASSED = 0
FAILED = []


def check(name, condition, detail=""):
    global PASSED
    if condition:
        PASSED += 1
        print(f"  [PASS] {name}")
    else:
        FAILED.append(f"{name} :: {detail}")
        print(f"  [FAIL] {name} :: {detail}")


def login(username, password):
    session = requests.Session()
    response = session.post(f"{BASE}/api/auth/login", json={"username": username, "password": password})
    if response.status_code != 200:
        raise RuntimeError(f"登录失败 {username}: {response.status_code} {response.text}")
    data = response.json()["data"]
    session.headers.update({
        "X-CSRF-Token": data["csrfToken"],
        "Content-Type": "application/json"
    })
    return session, data["user"]


def version(session):
    return session.get(f"{BASE}/api/sync/version").json()["data"]["version"]


def raw(session, method, path, body=None, expected=200, base_version=None):
    headers = {"X-Base-Version": base_version or version(session)}
    response = session.request(method, f"{BASE}{path}", json=body, headers=headers)
    if response.status_code != expected:
        raise AssertionError(
            f"{method} {path} 期望 {expected}，实际 {response.status_code}：{response.text[:400]}")
    return response


def call(session, method, path, body=None, expected=200, base_version=None):
    response = raw(session, method, path, body, expected, base_version)
    return response.json().get("data")


def get(session, path, params=None):
    response = session.get(f"{BASE}{path}", params=params)
    if response.status_code != 200:
        raise AssertionError(f"GET {path} -> {response.status_code} {response.text[:300]}")
    return response.json().get("data")


def goods_detail(session, goods_id):
    return get(session, f"/api/goods/{goods_id}")


def stock_of(session, goods_id):
    return float(goods_detail(session, goods_id)["goods"]["stockQty"])


def near(a, b, eps=1e-6):
    return abs(float(a) - float(b)) <= eps


def create_request(session, goods_id, main_qty, min_qty, department_id="1001", reason="验收测试"):
    return call(session, "POST", "/api/outbound-requests", {
        "goodsId": goods_id,
        "mainQty": main_qty,
        "minQty": min_qty,
        "departmentId": department_id,
        "reason": reason
    })


def submit_and_approve(admin, staff, request_id):
    call(staff, "POST", f"/api/outbound-requests/{request_id}/submit")
    return call(admin, "POST", f"/api/outbound-requests/{request_id}/approve")


def main():
    print("== 1. 登录与权限 ==")
    admin, admin_user = login("admin", "123456")
    staff, staff_user = login("staff", "123456")
    check("admin 登录成功且角色为 ADMIN", admin_user["role"] == "ADMIN", admin_user)
    check("staff 登录成功且角色为 STAFF", staff_user["role"] == "STAFF", staff_user)
    check("staff 访问报表返回 403", staff.get(f"{BASE}/api/reports/summary").status_code == 403)
    check("staff 访问审核接口返回 403",
          raw(staff, "POST", "/api/outbound-requests/1/approve", expected=403) is not None)
    check("admin 访问工作台数据成功", get(admin, "/api/reports/summary")["inStockGoodsCount"] >= 1)

    print("== 2. 最小单位换算 ==")
    r1 = create_request(staff, "3009", 0, 10)
    view1 = get(staff, f"/api/outbound-requests/{r1['id']}")
    check("0箱10包折算为 0.416667 箱", near(r1["totalMainQty"], 0.416667), r1["totalMainQty"])
    check("0箱10包展示为 10 包", view1["displayTotal"] == "10 包", view1["displayTotal"])
    r2 = create_request(staff, "3009", 47, 14)
    view2 = get(staff, f"/api/outbound-requests/{r2['id']}")
    check("47箱14包折算为 47.583333 箱", near(r2["totalMainQty"], 47.583333), r2["totalMainQty"])
    check("47箱14包展示为 47 箱 14 包", view2["displayTotal"] == "47 箱 14 包", view2["displayTotal"])
    check("展示不出现 47.58 / 47.6", "47.58" not in view2["displayTotal"] and "47.6" not in view2["displayTotal"])
    call(staff, "POST", f"/api/outbound-requests/{r1['id']}/cancel")
    call(staff, "POST", f"/api/outbound-requests/{r2['id']}/cancel")

    print("== 3. 出库审核通过 ==")
    before = stock_of(admin, "3001")
    check("初始库存 50 包 = 2.083333 箱", near(before, 2.083333), before)
    r3 = create_request(staff, "3001", 0, 10)
    call(staff, "POST", f"/api/outbound-requests/{r3['id']}/submit")
    admin_notifications = get(admin, "/api/notifications", {"page": 1, "size": 50})["records"]
    check("管理员收到提交提醒",
          any(n["type"] == "OUTBOUND_SUBMITTED" and n["bizId"] == r3["id"] for n in admin_notifications))
    call(admin, "POST", f"/api/outbound-requests/{r3['id']}/approve")
    after = stock_of(admin, "3001")
    detail = goods_detail(admin, "3001")
    check("审核后库存 40 包 = 1.666667 箱", near(after, 1.666667), after)
    check("展示为 1 箱 16 包", detail["goods"]["displayQty"] == "1 箱 16 包", detail["goods"]["displayQty"])
    flows = get(admin, "/api/stock-flows", {"goodsId": "3001", "bizType": "OUTBOUND"})["records"]
    check("创建出库流水且前后库存正确",
          flows and near(flows[0]["beforeQty"], 2.083333) and near(flows[0]["afterQty"], 1.666667), flows)
    staff_notifications = get(staff, "/api/notifications", {"page": 1, "size": 50})["records"]
    check("申请人收到审核通过通知",
          any(n["type"] == "OUTBOUND_APPROVED" and n["bizId"] == r3["id"] for n in staff_notifications))
    logs = get(admin, "/api/logs", {"actionType": "APPROVE", "page": 1, "size": 20})["records"]
    check("审核通过写入操作日志", len(logs) >= 1)

    print("== 4. 出库审核驳回 ==")
    stock_before_reject = stock_of(admin, "3001")
    r4 = create_request(staff, "3001", 1, 0)
    call(staff, "POST", f"/api/outbound-requests/{r4['id']}/submit")
    call(admin, "POST", f"/api/outbound-requests/{r4['id']}/reject", {"reason": "验收测试驳回"})
    view4 = get(staff, f"/api/outbound-requests/{r4['id']}")
    check("驳回后状态为 REJECTED", view4["status"] == "REJECTED", view4["status"])
    check("驳回后库存不变", near(stock_of(admin, "3001"), stock_before_reject))
    check("驳回原因已记录", view4["rejectReason"] == "验收测试驳回")
    staff_notifications = get(staff, "/api/notifications", {"page": 1, "size": 50})["records"]
    check("申请人收到驳回通知",
          any(n["type"] == "OUTBOUND_REJECTED" and n["bizId"] == r4["id"] for n in staff_notifications))

    print("== 5. 库存不足 ==")
    stock_pen = stock_of(admin, "3002")
    check("PEN-001 初始库存 5 箱", near(stock_pen, 5), stock_pen)
    r5 = create_request(staff, "3002", 6, 0)
    call(staff, "POST", f"/api/outbound-requests/{r5['id']}/submit")
    response = raw(admin, "POST", f"/api/outbound-requests/{r5['id']}/approve", expected=422)
    message = response.json()["message"]
    check("库存不足返回差额提示", "缺少 1 箱" in message and "24 盒" in message, message)
    check("库存不足不扣减库存", near(stock_of(admin, "3002"), stock_pen))
    flows_pen = get(admin, "/api/stock-flows", {"goodsId": "3002", "bizType": "OUTBOUND"})["records"]
    check("库存不足不创建成功出库流水", len(flows_pen) == 0)
    fail_logs = get(admin, "/api/logs", {"actionType": "APPROVE_FAIL", "page": 1, "size": 20})["records"]
    check("失败审核写入日志", len(fail_logs) >= 1)

    print("== 6. 批次扣减 FEFO ==")
    r6 = create_request(staff, "3003", 1, 0)
    call(staff, "POST", f"/api/outbound-requests/{r6['id']}/submit")
    call(admin, "POST", f"/api/outbound-requests/{r6['id']}/approve")
    batches = goods_detail(admin, "3003")["batches"]
    a = next((b for b in batches if b["batchNo"] == "M20260301A"), None)
    b = next((b for b in batches if b["batchNo"] == "M20260301B"), None)
    check("优先扣减到期更早的 A 批次", a and near(a["currentQty"], 1), a)
    check("较晚到期的 B 批次未扣减", b and near(b["currentQty"], 3), b)

    print("== 7. 过期批次 ==")
    r7 = create_request(staff, "3004", 1, 0)
    response = raw(staff, "POST", f"/api/outbound-requests/{r7['id']}/submit", expected=422)
    check("仅有过期批次时禁止提交出库", "过期" in response.json()["message"], response.json()["message"])
    check("过期货物库存未被扣减", near(stock_of(admin, "3004"), 4))
    call(staff, "POST", f"/api/outbound-requests/{r7['id']}/cancel")

    print("== 8. 入库 ==")
    created = call(admin, "POST", "/api/goods", {
        "sku": "INB-001",
        "barcode": None,
        "name": "入库测试品",
        "departmentId": "1002",
        "spec": "标准",
        "mainUnit": "箱",
        "minUnit": "包",
        "conversionRate": 24,
        "location": "E-01",
        "unitPrice": 50.00,
        "supplier": "验收供应商",
        "inboundDate": "2026-01-01",
        "shelfLifeDays": 365,
        "status": "IN_STOCK",
        "images": []
    })
    goods_id = created["id"]
    call(admin, "POST", "/api/inbound-orders", {
        "goodsId": goods_id,
        "supplier": "验收供应商",
        "qty": 10,
        "location": "E-01",
        "productionDate": "2026-01-01",
        "expiryDate": "2027-01-01",
        "batchNo": "INB20260101",
        "unitPrice": 50.00,
        "reason": "验收入库"
    })
    detail8 = goods_detail(admin, goods_id)
    check("入库后库存增加 10 箱", near(detail8["goods"]["stockQty"], 10), detail8["goods"]["stockQty"])
    check("批次列表出现新批次",
          any(x["batchNo"] == "INB20260101" for x in detail8["batches"]))
    flows8 = get(admin, "/api/stock-flows", {"goodsId": goods_id})["records"]
    check("入库流水包含操作前后库存",
          flows8 and near(flows8[0]["beforeQty"], 0) and near(flows8[0]["afterQty"], 10), flows8)

    print("== 9. 调拨 ==")
    total_before = stock_of(admin, "3005")
    call(admin, "POST", "/api/transfers", {
        "goodsId": "3005",
        "fromLocation": "A-03",
        "toLocation": "B-02",
        "qty": 3,
        "reason": "验收调拨"
    })
    detail9 = goods_detail(admin, "3005")
    rows = {row["location"]: float(row["qty"]) for row in detail9["stockRows"]}
    check("A-03 库位变为 7 箱", near(rows.get("A-03", 0), 7), rows)
    check("B-02 库位变为 3 箱", near(rows.get("B-02", 0), 3), rows)
    check("调拨不改变总库存", near(stock_of(admin, "3005"), total_before), stock_of(admin, "3005"))
    flows9 = get(admin, "/api/stock-flows", {"goodsId": "3005", "bizType": "TRANSFER"})["records"]
    check("创建调拨流水", len(flows9) >= 1)

    print("== 10. 盘点 ==")
    call(admin, "POST", "/api/stocktakes", {
        "scopeType": "GOODS",
        "goodsId": "3006",
        "actualQty": 9,
        "reason": "验收盘亏"
    })
    check("盘点后库存调整为 9 箱", near(stock_of(admin, "3006"), 9), stock_of(admin, "3006"))
    flows10 = get(admin, "/api/stock-flows", {"goodsId": "3006", "bizType": "STOCKTAKE"})["records"]
    check("创建盘点调整流水且差异为 -1",
          flows10 and near(flows10[0]["changeQty"], -1), flows10)

    print("== 11. 批量删除保护 ==")
    response = raw(admin, "DELETE", "/api/goods/3008", expected=422)
    check("有历史流水的货物禁止删除", "历史流水" in response.json()["message"], response.json()["message"])
    result = call(admin, "POST", "/api/goods/batch-delete", {"ids": ["3007", "3008"]})
    check("无库存无流水且停用的货物可删除", result["deleted"] == 1, result)
    check("有流水货物在批量删除中失败", len(result["failed"]) == 1, result)

    print("== 12. 同步冲突 ==")
    response = raw(admin, "PATCH", "/api/goods/3001", {
        "sku": "PAPER-001", "name": "A4复印纸", "departmentId": "1001", "spec": "500张/包",
        "mainUnit": "箱", "minUnit": "包", "conversionRate": 24, "location": "A-01",
        "unitPrice": 120.00, "supplier": "晨光文具", "inboundDate": "2026-01-10",
        "shelfLifeDays": 365, "status": "IN_STOCK", "version": 0, "confirmUnitChange": False
    }, expected=409, base_version="v1")
    conflict_data = response.json()["data"]
    check("旧 baseVersion 返回 409", response.status_code == 409)
    check("409 包含服务端当前版本", "serverVersion" in conflict_data, conflict_data)

    print("== 13. 防旧数据回退 ==")
    snapshot = get(admin, "/api/sync/snapshot")
    response = raw(admin, "POST", "/api/sync/snapshot", {
        "baseVersion": snapshot["version"],
        "clientId": "acceptance-test",
        "goods": [{
            "id": "3009",
            "updatedAt": "2000-01-01 00:00:00"
        }]
    }, expected=409)
    check("updatedAt 早于服务端时返回 409", "旧数据" in response.json()["message"],
          response.json()["message"])

    print("== 14. 空快照保护 ==")
    current = get(admin, "/api/sync/version")["version"]
    response = raw(admin, "POST", "/api/sync/snapshot", {
        "baseVersion": current,
        "clientId": "acceptance-test",
        "goods": []
    }, expected=409)
    check("空货物快照不能覆盖已有数据", "空货物快照" in response.json()["message"],
          response.json()["message"])

    print("== 附加：同步接口与登录锁定 ==")
    version_response = admin.get(f"{BASE}/api/sync/version")
    check("同步版本接口轻量（< 60 字节）", len(version_response.text) < 60, version_response.text)
    snapshot = get(admin, "/api/sync/snapshot")
    check("快照包含货物/部门/库存/批次/待办",
          all(key in snapshot for key in ["goods", "departments", "stockSummary", "batches", "pendingTasks"]))

    call(admin, "POST", "/api/users", {
        "username": "locktest",
        "displayName": "锁定测试",
        "role": "STAFF",
        "departmentId": "1001",
        "password": "123456"
    })
    last_status = None
    for _ in range(5):
        r = requests.post(f"{BASE}/api/auth/login", json={"username": "locktest", "password": "wrong"})
        last_status = r.status_code
    check("连续失败 5 次锁定账号（423）", last_status == 423, last_status)
    locked = requests.post(f"{BASE}/api/auth/login", json={"username": "locktest", "password": "123456"})
    check("锁定后正确密码也被拒绝", locked.status_code == 423, locked.status_code)

    print()
    print(f"通过 {PASSED} 项，失败 {len(FAILED)} 项")
    if FAILED:
        for item in FAILED:
            print(" - " + item)
        sys.exit(1)
    print("全部验收通过")


if __name__ == "__main__":
    main()
