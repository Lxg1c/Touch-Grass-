package dev.tempo.app;

import static dev.tempo.app.AppRules.Mode.*;
import static org.junit.Assert.*;

import org.junit.Test;

public class NavigationGateTest {
    private static NavigationGate.WindowCheck foreground(int id) {
        NavigationGate.WindowCheck windows = new NavigationGate.WindowCheck(id);
        windows.add(id, true, true, true, false);
        return windows;
    }

    @Test public void settingsBeneathInactivePipAllowsNextFullscreenVisit() {
        NavigationGate gate = new NavigationGate();
        gate.observe(AppRules.YOUTUBE, false);
        assertTrue(gate.claim(AppRules.YOUTUBE, ALL, 0));
        NavigationGate.WindowCheck settings = new NavigationGate.WindowCheck(2);
        settings.add(1, true, false, false, true);
        settings.add(2, true, true, true, false);
        assertTrue(settings.eligible(true));
        gate.observe(null, false);
        assertFalse(gate.claim(AppRules.YOUTUBE, ALL, 2000));
        assertTrue(foreground(1).eligible(true));
        gate.observe(AppRules.YOUTUBE, false);
        assertTrue(gate.claim(AppRules.YOUTUBE, ALL, 3000));
        assertFalse(gate.claim(AppRules.YOUTUBE, ALL, 8000));
    }

    @Test public void selectedForegroundBeneathPipUsesItsOwnRuleOnly() {
        NavigationGate gate = new NavigationGate();
        gate.observe(AppRules.YOUTUBE, false);
        assertTrue(gate.claim(AppRules.YOUTUBE, ALL, 0));
        NavigationGate.WindowCheck instagram = foreground(2);
        instagram.add(1, true, false, false, true);
        assertTrue(instagram.eligible(true));
        assertFalse(instagram.eligible(false));
        gate.observe(AppRules.INSTAGRAM, false);
        assertFalse(gate.claim(AppRules.YOUTUBE, ALL, 3000));
        assertTrue(gate.claim(AppRules.INSTAGRAM, ALL, 3000));
        assertFalse(gate.claim(AppRules.INSTAGRAM, ALL, 6000));
    }

    @Test public void rejectsPipRootAndAmbiguousFocus() {
        assertFalse(foreground(-1).eligible(true));
        assertFalse(new NavigationGate.WindowCheck(1).eligible(true));
        NavigationGate.WindowCheck floating = new NavigationGate.WindowCheck(1);
        floating.add(1, true, true, true, true);
        assertFalse(floating.eligible(true));
        NavigationGate.WindowCheck wrongRoot = new NavigationGate.WindowCheck(1);
        wrongRoot.add(2, true, true, true, false);
        assertFalse(wrongRoot.eligible(true));
        NavigationGate.WindowCheck system = new NavigationGate.WindowCheck(1);
        system.add(1, false, true, true, false);
        assertFalse(system.eligible(true));
        for (boolean active : new boolean[]{true, false}) {
            NavigationGate.WindowCheck partial = new NavigationGate.WindowCheck(1);
            partial.add(1, true, active, !active, false);
            assertFalse(partial.eligible(true));
            NavigationGate.WindowCheck otherFocus = foreground(1);
            otherFocus.add(2, true, active, !active, true);
            assertFalse(otherFocus.eligible(true));
        }
    }

    @Test public void rejectsSplitDuplicateUnknownAndMultipleFloatingWindows() {
        NavigationGate.WindowCheck split = foreground(1);
        split.add(2, true, false, false, false);
        assertFalse(split.eligible(true));
        NavigationGate.WindowCheck duplicate = foreground(1);
        duplicate.add(1, true, false, false, true);
        assertFalse(duplicate.eligible(true));
        NavigationGate.WindowCheck unknown = foreground(1);
        unknown.add(-1, true, false, false, true);
        assertFalse(unknown.eligible(true));
        NavigationGate.WindowCheck multiple = foreground(1);
        multiple.add(2, true, false, false, true);
        multiple.add(3, true, false, false, true);
        assertFalse(multiple.eligible(true));
    }

    @Test public void rejectsFloatingPlayersAndSmallRoots() {
        assertTrue(NavigationGate.fullSize(1080, 2400, 0, 90, 1080, 2260));
        assertTrue(NavigationGate.fullSize(2400, 1080, 0, 0, 2300, 1080));
        assertFalse(NavigationGate.fullSize(1080, 2400, 560, 1660, 1060, 2000));
        assertFalse(NavigationGate.fullSize(1080, 2400, 0, 0, 1080, 1200));
        assertFalse(NavigationGate.fullSize(1080, 2400, 20, 40, 1060, 2330));
    }

    @Test public void noRepeatedHomeUntilDifferentConfirmedForegroundAndCooldown() {
        NavigationGate gate = new NavigationGate();
        gate.observe(AppRules.YOUTUBE, false);
        assertTrue(gate.claim(AppRules.YOUTUBE, ALL, 0));
        gate.observe(AppRules.YOUTUBE, true);
        assertFalse(gate.claim(AppRules.YOUTUBE, ALL, 30_000));
        assertFalse(gate.claim(AppRules.YOUTUBE, SHORTS, 40_000));
        gate.observe(null, false);
        assertFalse(gate.claim(AppRules.YOUTUBE, ALL, 41_000));
        gate.observe(AppRules.YOUTUBE, false);
        assertTrue(gate.claim(AppRules.YOUTUBE, ALL, 42_000));
        gate.observe(null, false);
        gate.observe(AppRules.YOUTUBE, false);
        assertFalse(gate.claim(AppRules.YOUTUBE, ALL, 42_200));
    }

    @Test public void viewerBackIsNotRepeatedOnTheSameScreen() {
        NavigationGate gate = new NavigationGate();
        gate.observe(AppRules.INSTAGRAM, true);
        assertTrue(gate.claim(AppRules.INSTAGRAM, REELS, 0));
        assertFalse(gate.claim(AppRules.INSTAGRAM, REELS, 2000));
        gate.observe(AppRules.INSTAGRAM, false);
        gate.observe(AppRules.INSTAGRAM, true);
        assertTrue(gate.claim(AppRules.INSTAGRAM, REELS, 3000));
    }

    @Test public void launcherWithoutRootCanConfirmDepartureButNeverTriggerHomeItself() {
        NavigationGate gate = new NavigationGate();
        gate.observe(AppRules.YOUTUBE, false);
        assertTrue(gate.claim(AppRules.YOUTUBE, ALL, 0));
        gate.homeSent(100, 0);
        for (int id : new int[]{100, 100, -1, 202, -1, 202, 203, 100}) {
            gate.observeDeparture(id);
            assertTrue(gate.waitingForDeparture());
            assertFalse(gate.ready(AppRules.YOUTUBE, ALL, 3000));
        }
        gate.observeDeparture(202);
        gate.observeDeparture(202);
        assertFalse(gate.waitingForDeparture());
        assertFalse(gate.ready(AppRules.YOUTUBE, ALL, 3000));
        gate.observe(AppRules.YOUTUBE, false);
        assertTrue(gate.claim(AppRules.YOUTUBE, ALL, 3100));
    }

    @Test public void repeatedLaunchFromHomeReusesWindowAndExpiredOfflineLimit() throws Exception {
        long start = java.time.LocalDate.of(2026, 12, 31).atTime(12, 0)
                .atZone(java.time.ZoneId.systemDefault()).toInstant().toEpochMilli();
        LocalBudget local = new LocalBudget("", "", start, 0);
        local.edit("/api/limit", new org.json.JSONObject().put("limit_seconds", 60), start);
        AppRules rules = local.rules().guard;
        local.setUsage(rules.usage(AppRules.YOUTUBE, ALL, null, false));
        NavigationGate gate = new NavigationGate();
        for (long now = 60_000; now <= 81_000; now += 7000) {
            local.advance(start + now, now);
            assertTrue(local.blocked(rules.customKey(AppRules.YOUTUBE)));
            gate.observe(AppRules.YOUTUBE, false);
            assertTrue(gate.claim(AppRules.YOUTUBE, rules.restriction(AppRules.YOUTUBE, ALL,
                    local.blocked(rules.customKey(AppRules.YOUTUBE))), now));
            gate.homeSent(971, now);
            local.setUsage(AppRules.Usage.IDLE);
            assertTrue(gate.watchingHome(now + 50));
            gate.observeDeparture(971); // outgoing window
            gate.observeDeparture(-1);  // transition
            gate.observeDeparture(966); // full-screen launcher, no readable root
            assertTrue(gate.watchingHome(now + 350));
            gate.observeDeparture(966);
            assertFalse(gate.watchingHome(now + 450));
            assertFalse(gate.ready(AppRules.YOUTUBE, ALL, now + 6500));
            local.setUsage(rules.usage(AppRules.YOUTUBE, ALL, null, false));
        }
    }

    @Test public void homeWatchTimeoutOrAmbiguousWindowsNeverAllowAnotherHome() {
        NavigationGate gate = new NavigationGate();
        gate.observe(AppRules.YOUTUBE, false);
        assertTrue(gate.claim(AppRules.YOUTUBE, ALL, 1000));
        gate.homeSent(971, 1000);
        for (int id : new int[]{971, -1, 966, -1, 971, 971}) gate.observeDeparture(id);
        assertFalse(gate.watchingHome(5000));
        assertTrue(gate.waitingForDeparture());
        gate.observe(AppRules.YOUTUBE, false);
        assertFalse(gate.claim(AppRules.YOUTUBE, ALL, 40_000));
    }
}
