/*
Dark Matter Ship Builder JSON importer

Intended to be used with the JSON export from https://geph.github.io/dark-matter-ship-builder

Usage:
1. Select a ship actor token in Foundry VTT.
2. Run this as a script macro.
3. Paste JSON exported from the Dark Matter ship builder, or upload a JSON file.
4. Profit

The importer updates the selected actor and adds matching Dark Matter compendium items as best it can.
*/

const PACK_PACKAGE_PREFIX = "mage-hand-press-dark-matter";

function normalizeName(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/['']/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function titleFromSlug(slug) {
  return String(slug ?? "")
    .split("-")
    .filter(Boolean)
    .map(word => word[0]?.toUpperCase() + word.slice(1))
    .join(" ");
}

function firstShipFromPayload(payload, selectedActorName) {
  const ships = Array.isArray(payload?.ships)
    ? payload.ships
    : Array.isArray(payload)
      ? payload
      : [payload];

  if (!ships.length) throw new Error("No ship data found.");

  return ships.find(ship =>
    normalizeName(ship.name) && normalizeName(ship.name) === normalizeName(selectedActorName)
  ) ?? ships[0];
}

function darkMatterPacks(documentName = "Item") {
  return game.packs.filter(pack => {
    const packageName = pack.metadata?.packageName
      ?? pack.metadata?.package
      ?? pack.collection?.split(".")[0];

    return pack.documentName === documentName
      && String(packageName).startsWith(PACK_PACKAGE_PREFIX);
  });
}

async function loadDarkMatterDocs(documentName = "Item") {
  const docs = [];

  for (const pack of darkMatterPacks(documentName)) {
    try {
      const packDocs = await pack.getDocuments();
      docs.push(...packDocs.map(doc => ({ doc, pack })));
    } catch (error) {
      console.warn(`Could not load pack ${pack.collection}`, error);
    }
  }

  return docs;
}

function docSearchKeys(doc) {
  const source = doc.toObject();

  return [
    doc.name,
    source.system?.identifier,
    source.system?.slug,
    source.flags?.core?.sourceId,
    source.flags?.[PACK_PACKAGE_PREFIX]?.id,
    source.flags?.[PACK_PACKAGE_PREFIX]?.slug
  ].filter(Boolean).map(normalizeName);
}

function findDocByNames(entries, names) {
  const wanted = names.filter(Boolean).map(normalizeName);

  return entries.find(({ doc }) => {
    const keys = docSearchKeys(doc);
    return wanted.some(name => keys.includes(name));
  });
}

function buildWantedItemNames(ship) {
  const wanted = [];

  for (const [slug, count] of Object.entries(ship.systems ?? {})) {
    if (Number(count) > 0) {
      wanted.push({
        slug,
        name: titleFromSlug(slug),
        quantity: Number(count),
        category: "system"
      });
    }
  }

  for (const weapon of ship.weapons ?? []) {
    const slug = weapon.catalogId ?? weapon.id ?? weapon.type ?? weapon.name;
    wanted.push({
      slug,
      name: weapon.displayName || titleFromSlug(slug),
      quantity: 1,
      category: "weapon"
    });
  }

  for (const upgrade of ship.upgrades ?? []) {
    const slug = typeof upgrade === "string"
      ? upgrade
      : upgrade.catalogId ?? upgrade.id ?? upgrade.name;

    wanted.push({
      slug,
      name: titleFromSlug(slug),
      quantity: 1,
      category: "upgrade"
    });
  }

  for (const bay of ship.fighterBays ?? []) {
    const slug = bay.catalogId ?? bay.type ?? bay.name;
    wanted.push({
      slug,
      name: bay.displayName || titleFromSlug(slug),
      quantity: 1,
      category: "fighter"
    });
  }

  return wanted;
}

function buildBiography(ship) {
  return [
    ship.appearance && `<h2>Appearance</h2><p>${ship.appearance}</p>`,
    ship.condition && `<h2>Condition</h2><p>${ship.condition}</p>`,
    ship.interior && `<h2>Interior</h2><p>${ship.interior}</p>`,
    ship.uniqueTrait && `<h2>Unique Trait</h2><p>${ship.uniqueTrait}</p>`
  ].filter(Boolean).join("");
}

function buildActorUpdate(ship, actor) {
  const update = {
    name: ship.name || actor.name,
    "system.attributes.hp.max": ship.mhp ?? null,
    "system.attributes.hp.value": ship.mhpCurrent ?? ship.mhp ?? null,
    "system.attributes.sp.max": ship.shieldPoints ?? null,
    "system.attributes.sp.value": ship.shieldCurrent ?? ship.shieldPoints ?? null,
    "system.attributes.ac.calc": "flat",
    "system.attributes.ac.flat": ship.ac ?? null,
    "system.attributes.capacity.cargo.value": ship.cargo ?? null,
    "system.attributes.engine.class": ship.darkMatterClass ?? null,
    "system.details.biography.value": buildBiography(ship),
    "flags.darkMatterShipBuilder.import": ship
  };

  if (ship.totalSlots != null) {
    update["system.attributes.slots.max"] = ship.totalSlots;
  }

  if (ship.speed != null) {
    update["system.attributes.travel.speeds.cruise"] = ship.speed;
  }

  return update;
}

async function importShipBuilderJson(rawJson) {
  const token = canvas.tokens.controlled[0];
  if (!token) return ui.notifications.warn("Select a ship token first.");

  const actor = token.actor;
  if (!actor) return ui.notifications.warn("Selected token has no actor.");

  const payload = JSON.parse(rawJson);
  const ship = firstShipFromPayload(payload, actor.name);
  const itemEntries = await loadDarkMatterDocs("Item");
  const wantedItems = buildWantedItemNames(ship);
  const matchedItems = [];
  const missingItems = [];

  for (const wanted of wantedItems) {
    const match = findDocByNames(itemEntries, [wanted.slug, wanted.name]);

    if (!match) {
      missingItems.push(wanted.slug || wanted.name);
      continue;
    }

    const itemData = match.doc.toObject();
    delete itemData._id;

    itemData.flags ??= {};
    itemData.flags.darkMatterShipBuilder = {
      imported: true,
      sourceSlug: wanted.slug,
      category: wanted.category,
      quantity: wanted.quantity,
      compendium: match.pack.collection
    };

    if (wanted.quantity > 1) {
      foundry.utils.setProperty(itemData, "system.quantity", wanted.quantity);
    }

    matchedItems.push(itemData);
  }

  await actor.update(buildActorUpdate(ship, actor));

  if (matchedItems.length) {
    await actor.createEmbeddedDocuments("Item", matchedItems);
  }

  console.log("Dark Matter Ship Import", {
    actor,
    ship,
    matchedItems: matchedItems.map(item => item.name),
    missingItems
  });

  ui.notifications.info(
    `Imported ${ship.name || "ship"}: ${matchedItems.length} items added, ${missingItems.length} missing.`
  );

  if (missingItems.length) {
    ui.notifications.warn(`Missing compendium matches: ${missingItems.join(", ")}`);
  }
}

async function getJsonFromDialog() {
  const DialogV2 = foundry.applications.api.DialogV2;
  const inputId = `dark-matter-json-file-${foundry.utils.randomID()}`;
  const textareaId = `dark-matter-json-text-${foundry.utils.randomID()}`;

  const onFileChange = async event => {
    if (event.target?.id !== inputId) return;

    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".json") && file.type !== "application/json") {
      ui.notifications.warn("Please choose a JSON file.");
      return;
    }

    const textarea = document.getElementById(textareaId);
    if (!textarea) return;

    textarea.value = await file.text();
  };

  document.addEventListener("change", onFileChange);

  try {
    return await DialogV2.prompt({
      window: { title: "Import Dark Matter Ship JSON" },
      content: `
        <form>
          <div class="form-group">
            <label for="${inputId}">Upload JSON</label>
            <input id="${inputId}" type="file" name="jsonFile" accept=".json,application/json">
          </div>
          <div class="form-group stacked">
            <label for="${textareaId}">Paste ship builder JSON</label>
            <textarea id="${textareaId}" name="json" rows="18" style="width:100%; font-family:monospace;"></textarea>
          </div>
        </form>
      `,
      ok: {
        label: "Import onto Selected Actor",
        callback: (event, button) => button.form.elements.json.value
      }
    });
  } finally {
    document.removeEventListener("change", onFileChange);
  }
}

const rawJson = await getJsonFromDialog();
if (rawJson) await importShipBuilderJson(rawJson);
