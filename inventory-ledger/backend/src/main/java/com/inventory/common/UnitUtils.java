package com.inventory.common;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * 主单位 / 最小单位换算与智能展示。
 */
public final class UnitUtils {

    /**
     * 内部计算精度：9 位小数，避免 50 包 ÷ 24 等场景在多次加减中累积舍入误差；
     * API 输出统一四舍五入到 6 位小数。
     */
    public static final int SCALE = 9;
    public static final int API_SCALE = 6;

    private UnitUtils() {
    }

    public static void checkRate(int rate) {
        if (rate < 1 || rate > 999999) {
            throw BizException.badRequest("换算率必须是 1-999999 的正整数");
        }
    }

    /**
     * 总主单位数量 = 主单位数量 + 最小单位数量 / 换算率，保留 6 位小数（四舍五入）。
     */
    public static BigDecimal total(BigDecimal mainQty, BigDecimal minQty, int rate) {
        checkRate(rate);
        BigDecimal main = mainQty == null ? BigDecimal.ZERO : mainQty;
        BigDecimal min = minQty == null ? BigDecimal.ZERO : minQty;
        if (main.signum() < 0 || min.signum() < 0) {
            throw BizException.badRequest("数量不能为负数");
        }
        BigDecimal total = main.add(min.divide(BigDecimal.valueOf(rate), SCALE, RoundingMode.HALF_UP));
        return total.setScale(SCALE, RoundingMode.HALF_UP);
    }

    /**
     * 返回 [主单位整数部分, 最小单位数量]；最小单位四舍五入达到换算率时进位。
     */
    public static BigDecimal[] split(BigDecimal qty, int rate) {
        if (qty == null) {
            qty = BigDecimal.ZERO;
        }
        if (rate < 1) {
            rate = 1;
        }
        BigDecimal main = qty.setScale(0, RoundingMode.FLOOR);
        BigDecimal remainder = qty.subtract(main);
        if (remainder.signum() < 0) {
            remainder = BigDecimal.ZERO;
        }
        BigDecimal min = remainder.multiply(BigDecimal.valueOf(rate)).setScale(0, RoundingMode.HALF_UP);
        if (min.compareTo(BigDecimal.valueOf(rate)) >= 0) {
            main = main.add(BigDecimal.ONE);
            min = BigDecimal.ZERO;
        }
        return new BigDecimal[]{main, min};
    }

    /**
     * 智能展示：1.416667 箱 → "1 箱 10 包"；0.416667 箱 → "10 包"；无最小单位时展示主单位数量。
     */
    public static String display(BigDecimal qty, String mainUnit, String minUnit, Integer rateValue) {
        int rate = rateValue == null ? 1 : rateValue;
        if (qty == null) {
            qty = BigDecimal.ZERO;
        }
        if (minUnit == null || minUnit.isBlank() || rate <= 1 || mainUnit == null || mainUnit.isBlank()) {
            return trim(qty) + " " + (mainUnit == null ? "" : mainUnit).trim();
        }
        BigDecimal[] parts = split(qty, rate);
        BigDecimal main = parts[0];
        BigDecimal min = parts[1];
        if (main.signum() == 0 && min.signum() == 0) {
            return "0 " + mainUnit.trim();
        }
        if (main.signum() == 0) {
            return trim(min) + " " + minUnit.trim();
        }
        if (min.signum() == 0) {
            return trim(main) + " " + mainUnit.trim();
        }
        return trim(main) + " " + mainUnit.trim() + " " + trim(min) + " " + minUnit.trim();
    }

    /**
     * 库存不足提示：缺少 1 箱，即 24 包；缺少 1 箱 14 包。
     */
    public static String shortage(BigDecimal shortage, String mainUnit, String minUnit, Integer rateValue) {
        int rate = rateValue == null ? 1 : rateValue;
        BigDecimal value = shortage == null ? BigDecimal.ZERO : shortage;
        boolean wholeMain = value.stripTrailingZeros().scale() <= 0;
        if (wholeMain && minUnit != null && !minUnit.isBlank() && rate > 1) {
            BigDecimal minQty = value.multiply(BigDecimal.valueOf(rate)).setScale(0, RoundingMode.HALF_UP);
            return "缺少 " + trim(value) + " " + mainUnit + "，即 " + trim(minQty) + " " + minUnit;
        }
        return "缺少 " + display(value, mainUnit, minUnit, rate);
    }

    public static String trim(BigDecimal value) {
        if (value == null) {
            return "0";
        }
        BigDecimal stripped = value.stripTrailingZeros();
        return stripped.toPlainString();
    }

    public static BigDecimal zero() {
        return BigDecimal.ZERO.setScale(SCALE, RoundingMode.HALF_UP);
    }

    public static BigDecimal scale(BigDecimal value) {
        return (value == null ? BigDecimal.ZERO : value).setScale(SCALE, RoundingMode.HALF_UP);
    }
}
