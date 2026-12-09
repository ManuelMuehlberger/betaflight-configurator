/*
 * This file is part of Betaflight.
 *
 * Betaflight is free software. You can redistribute this software
 * and/or modify this software under the terms of the GNU General
 * Public License as published by the Free Software Foundation,
 * either version 3 of the License, or (at your option) any later
 * version.
 *
 * Betaflight is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.
 *
 * See the GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public
 * License along with this software.
 *
 * If not, see <http://www.gnu.org/licenses/>.
 */
import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import LedGrid from "../../src/components/tabs/led_strip/LedGrid.vue";

const touch = (x: number, y: number) => ({ clientX: x, clientY: y });

type TouchInit = { touches?: ReturnType<typeof touch>[]; changedTouches?: ReturnType<typeof touch>[] };

// Returns the event so a test can see whether the browser's emulated mouse click was cancelled
function fireTouch(target: Element, type: string, init: TouchInit = {}) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { touches: init.touches ?? [], changedTouches: init.changedTouches ?? [] });
    target.dispatchEvent(event);
    return event;
}

function tap(target: Element, x = 10, y = 10) {
    fireTouch(target, "touchstart", { touches: [touch(x, y)] });
    return fireTouch(target, "touchend", { changedTouches: [touch(x, y)] });
}
const cells = Array.from({ length: 256 }, () => ({ wireNumber: "", functions: [], directions: [], colorIndex: 0 }));

function grid() {
    return mount(LedGrid, {
        props: { gridLeds: cells, selectedIndices: new Set<number>(), hsvToColor: () => "", ledColors: [] },
    });
}

describe("LED grid touch selection", () => {
    it("keeps desktop click and shift-click selection working", async () => {
        const wrapper = grid();
        const first = wrapper.find('[data-index="0"]');
        await first.trigger("mousedown", { button: 0 });
        await first.trigger("mouseup", { button: 0 });
        expect(wrapper.emitted("selection-change")?.at(-1)?.[0]).toEqual(new Set([0]));
        await wrapper.setProps({ selectedIndices: new Set([0]) });
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift" }));
        const second = wrapper.find('[data-index="1"]');
        await second.trigger("mousedown", { button: 0 });
        await second.trigger("mouseup", { button: 0 });
        window.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift" }));
        expect(wrapper.emitted("selection-change")?.at(-1)?.[0]).toEqual(new Set([0, 1]));
        wrapper.unmount();
    });

    it("selects a rectangle with a mouse drag", async () => {
        const wrapper = grid();
        const container = wrapper.find(".led-grid-container");
        const first = wrapper.find('[data-index="0"]');
        const second = wrapper.find('[data-index="1"]');
        const rect = (left: number, right: number) => ({ left, right, top: 0, bottom: 20 }) as DOMRect;
        vi.spyOn(container.element, "getBoundingClientRect").mockReturnValue(rect(0, 100));
        vi.spyOn(first.element, "getBoundingClientRect").mockReturnValue(rect(0, 20));
        vi.spyOn(second.element, "getBoundingClientRect").mockReturnValue(rect(20, 40));
        await first.trigger("mousedown", { button: 0, clientX: 5, clientY: 5 });
        await container.trigger("mousemove", { clientX: 35, clientY: 15 });
        await container.trigger("mouseup", { button: 0 });
        expect(wrapper.emitted("selection-change")?.at(-1)?.[0]).toEqual(new Set([0, 1]));
        wrapper.unmount();
    });

    it("toggles cells and preserves other selected cells", async () => {
        const wrapper = grid();
        const cell = wrapper.find('[data-index="15"]');
        await cell.trigger("touchstart", { touches: [touch(10, 10)] });
        await cell.trigger("touchend", { touches: [], changedTouches: [touch(10, 10)] });
        expect(wrapper.emitted("selection-change")?.at(-1)?.[0]).toEqual(new Set([15]));
        expect(wrapper.emitted("selection-end")).toHaveLength(1);
        await wrapper.setProps({ selectedIndices: new Set([15, 2]) });
        await cell.trigger("touchstart", { touches: [touch(10, 10)] });
        await cell.trigger("touchend", { touches: [], changedTouches: [touch(10, 10)] });
        expect(wrapper.emitted("selection-change")?.at(-1)?.[0]).toEqual(new Set([2]));
        wrapper.unmount();
    });

    it("does not select when a swipe returns to its starting point or is cancelled", async () => {
        const wrapper = grid();
        const cell = wrapper.find('[data-index="0"]');
        await cell.trigger("touchstart", { touches: [touch(10, 10)] });
        await cell.trigger("touchmove", { touches: [touch(50, 10)] });
        await cell.trigger("touchend", { touches: [], changedTouches: [touch(10, 10)] });
        await cell.trigger("touchstart", { touches: [touch(10, 10)] });
        await cell.trigger("touchcancel");
        await cell.trigger("touchend", { touches: [], changedTouches: [touch(10, 10)] });
        expect(wrapper.emitted("selection-change")).toBeUndefined();
        expect(wrapper.emitted("selection-end")).toBeUndefined();
        wrapper.unmount();
    });

    it("cancels the emulated mouse click after a tap on a cell, so it is not toggled twice", () => {
        const wrapper = grid();
        expect(tap(wrapper.find('[data-index="3"]').element).defaultPrevented).toBe(true);
        expect(wrapper.emitted("selection-change")).toHaveLength(1);
        wrapper.unmount();
    });

    it("keeps the selection when a tap lands between cells", async () => {
        const wrapper = grid();
        await wrapper.setProps({ selectedIndices: new Set([4, 9]) });
        const gapTap = tap(wrapper.find(".led-grid-container").element);
        // Not cancelled, the emulated mousedown would reach the desktop handler and clear the selection
        expect(gapTap.defaultPrevented).toBe(true);
        expect(wrapper.emitted("selection-change")).toBeUndefined();
        expect(wrapper.emitted("selection-end")).toBeUndefined();
        wrapper.unmount();
    });

    it("leaves a swipe alone so the browser can scroll", () => {
        const wrapper = grid();
        const cell = wrapper.find('[data-index="0"]').element;
        fireTouch(cell, "touchstart", { touches: [touch(10, 10)] });
        fireTouch(cell, "touchmove", { touches: [touch(80, 12)] });
        const end = fireTouch(cell, "touchend", { changedTouches: [touch(80, 12)] });
        expect(end.defaultPrevented).toBe(false);
        expect(wrapper.emitted("selection-change")).toBeUndefined();
        wrapper.unmount();
    });

    it("ignores two-finger gestures, including a second finger added mid-tap", () => {
        const wrapper = grid();
        const cell = wrapper.find('[data-index="5"]').element;
        fireTouch(cell, "touchstart", { touches: [touch(10, 10), touch(60, 60)] });
        fireTouch(cell, "touchend", { touches: [touch(60, 60)], changedTouches: [touch(10, 10)] });
        fireTouch(cell, "touchend", { changedTouches: [touch(60, 60)] });

        fireTouch(cell, "touchstart", { touches: [touch(10, 10)] });
        fireTouch(cell, "touchmove", { touches: [touch(10, 10), touch(60, 60)] });
        fireTouch(cell, "touchend", { touches: [touch(60, 60)], changedTouches: [touch(10, 10)] });
        fireTouch(cell, "touchend", { changedTouches: [touch(60, 60)] });

        expect(wrapper.emitted("selection-change")).toBeUndefined();
        wrapper.unmount();
    });

    it("still selects with the mouse after touch input", async () => {
        const wrapper = grid();
        tap(wrapper.find('[data-index="7"]').element);
        await wrapper.setProps({ selectedIndices: new Set([7]) });
        const other = wrapper.find('[data-index="8"]');
        await other.trigger("mousedown", { button: 0 });
        await other.trigger("mouseup", { button: 0 });
        expect(wrapper.emitted("selection-change")?.at(-1)?.[0]).toEqual(new Set([8]));
        wrapper.unmount();
    });
});
