package com.inventory.common;

import com.inventory.common.BizException;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.math.RoundingMode;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class UnitUtilsTest {

    private static BigDecimal qty(String value) {
        return new BigDecimal(value);
    }

    @Test
    void totalMainQtyFromDualInput() {
        assertEquals(new BigDecimal("0.416667"),
                UnitUtils.total(qty("0"), qty("10"), 24).setScale(6, RoundingMode.HALF_UP));
        assertEquals(new BigDecimal("47.583333"),
                UnitUtils.total(qty("47"), qty("14"), 24).setScale(6, RoundingMode.HALF_UP));
        assertEquals(new BigDecimal("2.083333"),
                UnitUtils.total(qty("2"), qty("2"), 24).setScale(6, RoundingMode.HALF_UP));
    }

    @Test
    void smartDisplayExamples() {
        assertEquals("10 包", UnitUtils.display(qty("0.416667"), "箱", "包", 24));
        assertEquals("1 箱 10 包", UnitUtils.display(qty("1.416667"), "箱", "包", 24));
        assertEquals("47 箱 14 包", UnitUtils.display(qty("47.583333"), "箱", "包", 24));
        assertEquals("1 箱 16 包", UnitUtils.display(qty("1.666667"), "箱", "包", 24));
    }

    @Test
    void minUnitCarriesWhenRoundedToRate() {
        BigDecimal almostOneMain = new BigDecimal("23.999999").divide(new BigDecimal("24"), 9, RoundingMode.HALF_UP);
        assertEquals("1 箱", UnitUtils.display(almostOneMain, "箱", "包", 24));
    }

    @Test
    void displayWithoutMinUnit() {
        assertEquals("2.5 箱", UnitUtils.display(qty("2.5"), "箱", null, 1));
        assertEquals("3 件", UnitUtils.display(qty("3.000000"), "件", "", 1));
    }

    @Test
    void shortageMessage() {
        assertEquals("缺少 1 箱，即 24 包",
                UnitUtils.shortage(BigDecimal.ONE, "箱", "包", 24));
        assertEquals("缺少 1 箱 14 包",
                UnitUtils.shortage(new BigDecimal("1.583333"), "箱", "包", 24));
    }

    @Test
    void rejectsNegativeAndInvalidRate() {
        assertThrows(BizException.class, () -> UnitUtils.total(qty("-1"), qty("0"), 24));
        assertThrows(BizException.class, () -> UnitUtils.total(qty("1"), qty("0"), 0));
        assertThrows(BizException.class, () -> UnitUtils.total(qty("1"), qty("0"), 1000000));
    }
}
