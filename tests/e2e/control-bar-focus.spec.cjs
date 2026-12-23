const { test, expect } = require('./fixtures.cjs');

// These scenarios require saved shortcuts rather than a fresh empty profile.
test.use({ seedShortcuts: true });

async function barIsOffscreen(page) {
  return page.locator('#controlBar').evaluate((bar) => {
    const rect = bar.getBoundingClientRect();
    return rect.right <= 0 || rect.left >= innerWidth
      || rect.bottom <= 0 || rect.top >= innerHeight;
  });
}

test('auto-hide clears stale hover on window blur at every edge', async ({ liaPage }) => {
  for (const position of ['right', 'left', 'top', 'bottom']) {
    await test.step(position, async () => {
      await liaPage.mouse.move(640, 360);
      await liaPage.evaluate(async (edge) => {
        await setControlBarPosition(edge);
        await setAutoHideControlBarEnabled(true);
      }, position);
      const viewport = liaPage.viewportSize();
      const x = position === 'left' ? 1 : position === 'right' ? viewport.width - 1 : viewport.width / 2;
      const y = position === 'top' ? 1 : position === 'bottom' ? viewport.height - 1 : viewport.height / 2;
      await liaPage.mouse.move(x, y);
      const bar = liaPage.locator('#controlBar');
      await expect(bar).toHaveClass(/is-revealed/);
      await bar.hover();
      // Model a window switch without pointerleave. Chromium can keep :hover.
      await liaPage.evaluate(() => window.dispatchEvent(new Event('blur')));
      await expect(bar).not.toHaveClass(/is-revealed/);
      await expect.poll(() => barIsOffscreen(liaPage)).toBe(true);
      expect(await liaPage.evaluate(() => isControlBarHovered)).toBe(false);
      await liaPage.mouse.move(viewport.width / 2, viewport.height / 2);
      await liaPage.mouse.move(x, y);
      await expect(bar).toHaveClass(/is-revealed/);
    });
  }
});

test('auto-hide keeps open flyouts and the bar through blur and focus', async ({ liaPage }) => {
  await liaPage.evaluate(async () => {
    await storageSet(PROFILES_ENABLED_KEY, true);
    state.profilesEnabled = true;
    updateProfilesVisibility();
    await setAutoHideControlBarEnabled(true);
  });
  for (const [button, menu] of [['settingsButton', 'settingsMenu'], ['profilesButton', 'profilesMenu'], ['widgetsButton', 'widgetsMenu']]) {
    await liaPage.evaluate((id) => document.getElementById(id).focus(), button);
    await liaPage.keyboard.press('Enter');
    await expect(liaPage.locator(`#${menu}`)).toBeVisible();
    await liaPage.evaluate(() => {
      window.dispatchEvent(new Event('blur'));
      // Settings can reapply auto-hide while Lia is unfocused.
      applyControlBarAutoHide();
    });
    await expect(liaPage.locator(`#${menu}`)).toBeVisible();
    await expect(liaPage.locator(`#${button}`)).toHaveAttribute('aria-expanded', 'true');
    await expect(liaPage.locator('#controlBar')).toHaveClass(/is-revealed/);
    await liaPage.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(liaPage.locator(`#${menu}`)).toBeVisible();
    await expect(liaPage.locator('#controlBar')).toHaveClass(/is-revealed/);
    await liaPage.keyboard.press('Escape');
    await expect(liaPage.locator(`#${menu}`)).toBeHidden();
  }
});

test('blur preserves the control bar and menus when auto-hide is disabled', async ({ liaPage }) => {
  await liaPage.locator('#settingsButton').click();
  await liaPage.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(liaPage.locator('#settingsMenu')).toBeVisible();
  expect(await barIsOffscreen(liaPage)).toBe(false);
});

test('unfocused documents ignore keyboard reveal and settings reapplication', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const result = await liaPage.evaluate(() => {
    Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
    try {
      window.dispatchEvent(new Event('blur'));
      settingsButton.focus();
      const afterEvents = controlBar.classList.contains('is-revealed');
      applyControlBarAutoHide();
      return { afterEvents, afterApply: controlBar.classList.contains('is-revealed') };
    } finally {
      delete document.hasFocus;
    }
  });
  expect(result).toEqual({ afterEvents: false, afterApply: false });
});

test('pointer reveal works without document focus at every edge', async ({ liaPage }) => {
  for (const position of ['right', 'left', 'top', 'bottom']) {
    await test.step(position, async () => {
      await liaPage.mouse.move(640, 360);
      await liaPage.evaluate(async (edge) => {
        await setControlBarPosition(edge);
        await setAutoHideControlBarEnabled(true);
        // Address-bar focus leaves the page visible but makes hasFocus false.
        Object.defineProperty(document, 'hasFocus', { configurable: true, value: () => false });
        window.dispatchEvent(new Event('blur'));
      }, position);
      try {
        const bar = liaPage.locator('#controlBar');
        await expect.poll(() => barIsOffscreen(liaPage)).toBe(true);
        const viewport = liaPage.viewportSize();
        const x = position === 'left' ? 1 : position === 'right' ? viewport.width - 1 : viewport.width / 2;
        const y = position === 'top' ? 1 : position === 'bottom' ? viewport.height - 1 : viewport.height / 2;
        await liaPage.mouse.move(viewport.width / 2, viewport.height / 2);
        await liaPage.mouse.move(x, y);
        await expect(bar).toHaveClass(/is-revealed/);
        await expect.poll(() => barIsOffscreen(liaPage)).toBe(false);
        await bar.hover();
        await expect(bar).toHaveClass(/is-revealed/);
        expect(await liaPage.evaluate(() => document.hasFocus())).toBe(false);
      } finally {
        await liaPage.evaluate(() => { delete document.hasFocus; });
      }
    });
  }
});

test('hidden documents ignore pointer and keyboard reveal', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const result = await liaPage.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      document.dispatchEvent(new PointerEvent('pointermove', { clientX: innerWidth - 1, clientY: innerHeight / 2 }));
      controlBar.dispatchEvent(new PointerEvent('pointerenter'));
      settingsButton.focus();
      const afterEvents = controlBar.classList.contains('is-revealed');
      applyControlBarAutoHide();
      return { afterEvents, afterApply: controlBar.classList.contains('is-revealed') };
    } finally {
      delete document.hidden;
    }
  });
  expect(result).toEqual({ afterEvents: false, afterApply: false });
});

test('pointer positions outside the viewport do not reveal the bar', async ({ liaPage }) => {
  for (const position of ['right', 'left']) {
    const revealed = await liaPage.evaluate(async (edge) => {
      await setControlBarPosition(edge);
      await setAutoHideControlBarEnabled(true);
      const clientX = edge === 'right' ? innerWidth + 40 : -40;
      document.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY: innerHeight / 2 }));
      return controlBar.classList.contains('is-revealed');
    }, position);
    expect(revealed).toBe(false);
  }
});

for (const [kind, handle] of [['shortcut', '.tile'], ['search widget', '#searchConfigButton']]) {
  test(`dragging a ${kind} to the edge does not reveal the bar`, async ({ liaPage }) => {
    await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
    const viewport = liaPage.viewportSize();
    const bar = liaPage.locator('#controlBar');
    await liaPage.evaluate(() => {
      window.__barRevealedDuringDrag = false;
      new MutationObserver(() => {
        if (controlBar.classList.contains('is-revealed')) window.__barRevealedDuringDrag = true;
      }).observe(controlBar, { attributes: true, attributeFilter: ['class'] });
    });
    const box = await liaPage.locator(handle).first().boundingBox();
    await liaPage.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await liaPage.mouse.down();
    await liaPage.mouse.move(viewport.width - 1, viewport.height / 2, { steps: 8 });
    await liaPage.mouse.move(viewport.width - 2, viewport.height / 2 + 4);
    await liaPage.mouse.move(viewport.width + 20, viewport.height / 2);
    await liaPage.mouse.move(viewport.width - 1, viewport.height / 2);
    expect(await liaPage.evaluate(() => window.__barRevealedDuringDrag)).toBe(false);
    await liaPage.mouse.up();
    await expect(bar).not.toHaveClass(/is-revealed/);
    // The next movement after the drop reveals the bar as usual.
    await liaPage.mouse.move(viewport.width - 2, viewport.height / 2);
    await expect(bar).toHaveClass(/is-revealed/);
  });
}

test('starting a drag hides an already revealed bar', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const viewport = liaPage.viewportSize();
  const bar = liaPage.locator('#controlBar');
  await liaPage.mouse.move(viewport.width - 1, viewport.height / 2);
  await expect(bar).toHaveClass(/is-revealed/);
  const box = await liaPage.locator('.tile').first().boundingBox();
  // Simulate pressing a shortcut while the bar is still open, then dragging
  // through the reveal zone.
  await liaPage.locator('.tile').first().dispatchEvent('pointerdown', {
    button: 0, pointerId: 1, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2
  });
  await liaPage.evaluate(({ x, y }) => {
    document.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: x, clientY: y }));
  }, { x: viewport.width - 1, y: viewport.height / 2 });
  await expect(bar).not.toHaveClass(/is-revealed/);
  await liaPage.evaluate(() => cancelGridDrags());
});

for (const kind of ['shortcut', 'search', 'notes']) {
  test(`starting a ${kind} drag closes open flyouts`, async ({ liaPage }) => {
    const result = await liaPage.evaluate(async (kind) => {
      if (kind === 'notes') {
        await persistWidgetLayout((profile) => ({ notesWidget: { ...profile.notesWidget, enabled: true } }));
      }
      toggleSettingsMenu();
      openSearchProviderMenu('search');
      const [down, move] = {
        shortcut: [handlePointerDown, handlePointerMove],
        search: [handleSearchPointerDown, handleSearchPointerMove],
        notes: [handleNotesPointerDown, handleNotesPointerMove]
      }[kind];
      down({ button: 0, pointerId: 1, clientX: 100, clientY: 100, target: document.querySelector('.tile') });
      const event = (clientX) => ({ pointerId: 1, clientX, clientY: 100, preventDefault() {} });
      const flyoutsOpen = () => [!settingsMenu.hidden, !searchProviderMenu.hidden];
      move(event(104));
      const beforeDrag = flyoutsOpen();
      move(event(140));
      const afterDrag = flyoutsOpen();
      cancelGridDrags();
      return { beforeDrag, afterDrag };
    }, kind);
    expect(result).toEqual({ beforeDrag: [true, true], afterDrag: [false, false] });
  });
}

test('a clicked bar button does not reveal the bar when Lia regains focus', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const viewport = liaPage.viewportSize();
  const bar = liaPage.locator('#controlBar');
  await liaPage.mouse.move(viewport.width - 1, viewport.height / 2);
  await expect(bar).toHaveClass(/is-revealed/);
  await expect.poll(() => barIsOffscreen(liaPage)).toBe(false);
  await liaPage.locator('#settingsButton').click();
  await liaPage.locator('#settingsButton').click();
  await expect(liaPage.locator('#settingsMenu')).toBeHidden();
  await liaPage.mouse.move(viewport.width / 2, viewport.height / 2);
  await expect(bar).not.toHaveClass(/is-revealed/);
  expect(await liaPage.evaluate(() => document.activeElement === settingsButton)).toBe(true);
  // Chromium refocuses the active element when its window regains focus, so
  // a real return also delivers focusin to the bar button.
  await liaPage.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    settingsButton.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  });
  await expect(bar).not.toHaveClass(/is-revealed/);
});

test('a flyout left open through a window switch closes normally on return', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const viewport = liaPage.viewportSize();
  const bar = liaPage.locator('#controlBar');
  await liaPage.mouse.move(viewport.width - 1, viewport.height / 2);
  await liaPage.locator('#settingsButton').click();
  await expect(liaPage.locator('#settingsMenu')).toBeVisible();
  await liaPage.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    document.activeElement.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
  await expect(liaPage.locator('#settingsMenu')).toBeVisible();
  await expect(bar).toHaveClass(/is-revealed/);
  await liaPage.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    document.activeElement.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
  });
  await expect(bar).toHaveClass(/is-revealed/);
  await liaPage.mouse.move(viewport.width / 2, viewport.height / 2);
  await liaPage.locator('#settingsButton').click();
  await expect(liaPage.locator('#settingsMenu')).toBeHidden();
  await liaPage.mouse.move(viewport.width / 2 + 10, viewport.height / 2);
  await expect(bar).not.toHaveClass(/is-revealed/);
});

test('keyboard focus still reveals the auto-hidden bar', async ({ liaPage }) => {
  await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
  const bar = liaPage.locator('#controlBar');
  await expect(bar).not.toHaveClass(/is-revealed/);
  await liaPage.evaluate(() => document.activeElement?.blur());
  for (let i = 0; i < 40; i += 1) {
    await liaPage.keyboard.press('Tab');
    if (await liaPage.evaluate(() => controlBar.contains(document.activeElement))) break;
  }
  expect(await liaPage.evaluate(() => controlBar.contains(document.activeElement))).toBe(true);
  await expect(bar).toHaveClass(/is-revealed/);
});

for (const position of ['right', 'left', 'top', 'bottom']) {
  test(`reveal covers the full bar with an even margin at the ${position} edge`, async ({ liaPage }) => {
    for (const [profilesEnabled, width] of [[false, 1280], [true, 1280], [true, 500]]) {
      await liaPage.setViewportSize({ width, height: 720 });
      await liaPage.evaluate(async ({ edge, profilesEnabled }) => {
        await setAutoHideControlBarEnabled(false);
        await setControlBarPosition(edge);
        state.profilesEnabled = profilesEnabled;
        updateProfilesVisibility();
      }, { edge: position, profilesEnabled });
      const bar = liaPage.locator('#controlBar');
      // Measure the visible footprint independently of the hidden transform.
      await bar.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)));
      const rect = await bar.boundingBox();
      const vertical = position === 'left' || position === 'right';
      const inward = vertical
        ? position === 'left' ? rect.x + rect.width : width - rect.x
        : position === 'top' ? rect.y + rect.height : 720 - rect.y;
      const start = vertical ? rect.y : rect.x;
      const end = start + (vertical ? rect.height : rect.width);
      const point = (depth, along) => vertical
        ? { x: position === 'left' ? depth : width - depth, y: along }
        : { x: along, y: position === 'top' ? depth : 720 - depth };
      await liaPage.mouse.move(width / 2, 720 / 2);
      await liaPage.evaluate(() => setAutoHideControlBarEnabled(true));
      await expect.poll(() => barIsOffscreen(liaPage)).toBe(true);
      // Approach just beyond both ends and beyond the inner edge of the bar.
      // These points never hover the bar itself, even after it reveals.
      for (const along of [start - 12, (start + end) / 2, end + 12]) {
        await liaPage.mouse.move(width / 2, 720 / 2);
        const target = point(inward + 12, along);
        await liaPage.mouse.move(target.x, target.y);
        await expect(bar).toHaveClass(/is-revealed/);
      }
      // Check a pixel inside and outside the 16 px margin. Transformed bounds
      // can be fractional, so avoid equality at the exact boundary.
      const points = [[inward + 15, start - 15], [inward + 15, end + 15],
        [inward + 17, (start + end) / 2], [1, start - 17], [1, end + 17]]
        .map(([depth, along]) => point(depth, along));
      const results = await liaPage.evaluate((points) => points.map(({ x, y }) => {
        document.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y }));
        return controlBar.classList.contains('is-revealed');
      }), points);
      expect(results, JSON.stringify({ position, profilesEnabled, width, rect, points })).toEqual([true, true, false, false, false]);
    }
  });
}

test('a text selection released outside a flyout keeps it open', async ({ liaPage }) => {
  await liaPage.locator('#settingsButton').click();
  await liaPage.locator('#bgTypeSelect').selectOption('image');
  const input = liaPage.locator('#bgUrlInput');
  await input.fill('https://example.com/selected-background.jpg');
  const field = await input.boundingBox();
  const menu = await liaPage.locator('#settingsMenu').boundingBox();
  // Release well left of the flyout, over the page.
  const outsideX = Math.max(4, menu.x - 80);
  await liaPage.mouse.move(field.x + field.width - 4, field.y + field.height / 2);
  await liaPage.mouse.down();
  await liaPage.mouse.move(outsideX, field.y + field.height / 2, { steps: 8 });
  await liaPage.mouse.up();
  await expect(liaPage.locator('#settingsMenu')).toBeVisible();
  expect(await liaPage.evaluate(() => bgUrlInput.selectionEnd - bgUrlInput.selectionStart)).toBeGreaterThan(0);

  await liaPage.mouse.click(outsideX, field.y + field.height / 2);
  await expect(liaPage.locator('#settingsMenu')).toBeHidden();
});
