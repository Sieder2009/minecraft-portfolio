import { useEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { SkinViewer as SkinView3D } from "skinview3d";
import { useLenis } from "./SmoothScrollProvider.jsx";
import { usePlayerOutfit } from "../hooks/usePlayerOutfit.js";
import { usePlayerSearch } from "../hooks/useMinecraftProfile.js";
import { prefersReducedMotion } from "../lib/animation.js";
import { setWorldPaused } from "../lib/world.js";
import { getWalker, setWalkerVisitor } from "../lib/walker.js";
import { skinUrlFor } from "../lib/skin.js";
import { capeNameForHash, capeTextureUrl, listCapes } from "../lib/capes.js";
import { trimmedUuid } from "../lib/profile.js";
import {
  ARMOR_MATERIALS,
  ARMOR_SLOTS,
  DEFAULT_ARMOR_MATERIAL,
  DEFAULT_LEATHER_COLOR,
  DYES,
  EMPTY_ARMOR,
  TRIM_MATERIALS,
  TRIM_PATTERNS,
  armorItemIcon,
  armorItemName,
} from "../lib/armor.js";

const DEFAULT_SKIN_URL = skinUrlFor("MHF_Steve");
const BARRIER_ICON = "assets/mc/items/barrier.png";
const SKIN_MODELS = { slim: "slim", classic: "default" };
const TABS = [
  { id: "profile", label: "Profil" },
  { id: "armor", label: "Rüstung" },
];

function getFocusable(container) {
  return Array.from(
    container.querySelectorAll(
      'a[href], button:not([disabled]), textarea, input:not([disabled]), select, [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !(el.type === "radio" && !el.checked));
}

export default function Wardrobe({
  tab,
  onTabChange,
  onClose,
  focusSearch,
  minecraftName,
  minecraftCreated,
  profileStatus,
  profile,
  capes,
  capeHash,
  onCapeChange,
  armor,
  onArmorChange,
  outfit,
}) {
  const dialogRef = useRef(null);
  const closeBtnRef = useRef(null);
  const searchInputRef = useRef(null);
  const lenisRef = useLenis();

  // The hero keeps showing the owner, with the owner's cape. But a visitor who
  // looks up their own profile becomes the walker on the path in the 3D world
  // (remembered for next time, until "Zurück zu …"), and "Dein Profil" opens
  // straight on them again.
  const [remembered] = useState(() => (focusSearch ? getWalker().visitor : null));
  const search = usePlayerSearch(remembered?.profile);
  const [visitorCape, setVisitorCape] = useState(() => ({
    uuid: remembered?.profile.uuid ?? null,
    hash: remembered?.capeHash ?? null,
  }));
  // Up here so switching to the profile tab and back keeps the selected cell.
  const [armorCell, setArmorCell] = useState(() => ({
    row: ARMOR_SLOTS.find((s) => armor[s.id].material)?.id ?? ARMOR_SLOTS[0].id,
    col: "material",
  }));
  const visitor = search.player && trimmedUuid(search.player.uuid) !== trimmedUuid(profile?.uuid) ? search.player : null;
  const visitorCapeHash = visitor && (visitorCape.uuid === visitor.uuid ? visitorCape.hash : visitor.capeHash);
  const ownerSkinUrl = minecraftName ? skinUrlFor(minecraftName) : DEFAULT_SKIN_URL;

  const shownProfile = visitor ?? profile;
  const shownUuid = trimmedUuid(shownProfile?.uuid);
  const name = shownProfile?.name || minecraftName || "Steve";

  useEffect(() => {
    if (!search.player) return; // nobody looked up (yet)
    // looking up the owner sends the owner walking again
    setWalkerVisitor(visitor ? { profile: visitor, capeHash: visitorCapeHash } : null);
  }, [search.player, visitor, visitorCapeHash]);

  useEffect(() => {
    (focusSearch ? searchInputRef : closeBtnRef).current?.focus();
    document.body.style.overflow = "hidden";
    lenisRef?.current?.stop();
    setWorldPaused(true);

    function onKeyDown(e) {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusable = getFocusable(dialogRef.current);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      lenisRef?.current?.start();
      setWorldPaused(false);
    };
  }, [onClose, lenisRef, focusSearch]);

  function onTabKeyDown(e) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
    onTabChange(next.id);
    document.getElementById(`wardrobe-tab-${next.id}`)?.focus();
  }

  // Rendered into <body>: the hero content sits inside a transformed element,
  // which would otherwise pin this fixed overlay to the hero instead of the
  // screen.
  return createPortal(
    <div className="wardrobe">
      <div className="wardrobe__backdrop" onClick={onClose} />
      <div
        className="wardrobe__dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wardrobeTitle"
        ref={dialogRef}
        data-lenis-prevent
      >
        <button
          type="button"
          className="lightbox__close wardrobe__close"
          aria-label="Schließen"
          onClick={onClose}
          ref={closeBtnRef}
        >
          &times;
        </button>

        <WardrobeStage
          skinUrl={visitor ? (visitor.skinUrl ?? skinUrlFor(shownUuid)) : ownerSkinUrl}
          model={visitor?.model}
          outfit={outfit}
          capeHash={visitor ? visitorCapeHash : capeHash}
        />

        <div className="wardrobe__panel">
          <h2 id="wardrobeTitle" className="wardrobe__title">
            <img
              className="pixelated"
              src={`https://mc-heads.net/avatar/${encodeURIComponent(shownUuid || name)}/64`}
              width="32"
              height="32"
              alt=""
            />
            {name}
          </h2>
          <div className="wardrobe__tabs" role="tablist" aria-label="Ansicht">
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`wardrobe-tab-${t.id}`}
                type="button"
                role="tab"
                className="wardrobe__tab"
                aria-selected={tab === t.id}
                aria-controls={`wardrobe-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => onTabChange(t.id)}
                onKeyDown={onTabKeyDown}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div
            id={`wardrobe-panel-${tab}`}
            className="wardrobe__tabpanel"
            role="tabpanel"
            aria-labelledby={`wardrobe-tab-${tab}`}
          >
            {tab === "profile" ? (
              <ProfileTab
                name={name}
                status={visitor ? "ready" : profileStatus}
                profile={shownProfile}
                created={visitor ? null : minecraftCreated}
                capes={visitor ? listCapes([], visitor.capeHash) : capes}
                capeHash={visitor ? visitorCapeHash : capeHash}
                onCapeChange={visitor ? (hash) => setVisitorCape({ uuid: visitor.uuid, hash }) : onCapeChange}
                search={search}
                searchInputRef={searchInputRef}
                visitor={visitor}
                ownerName={profile?.name || minecraftName}
              />
            ) : (
              <ArmorTab armor={armor} onArmorChange={onArmorChange} cell={armorCell} onCellChange={setArmorCell} />
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* --- the big model on the left ------------------------------------------------ */

function WardrobeStage({ skinUrl, model, outfit, capeHash }) {
  const canvasRef = useRef(null);
  const [viewer, setViewer] = useState(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let v;
    try {
      v = new SkinView3D({ canvas, width: 300, height: 420 });
    } catch {
      return;
    }
    v.autoRotate = !prefersReducedMotion;
    v.autoRotateSpeed = 0.5;
    v.playerWrapper.rotation.y = 0.5;
    // once someone grabs the model, it stays where they leave it
    const stopRotate = () => (v.autoRotate = false);
    canvas.addEventListener("pointerdown", stopRotate);

    setViewer(v);
    return () => {
      canvas.removeEventListener("pointerdown", stopRotate);
      setViewer(null);
      v.dispose();
    };
  }, []);

  // Loaded here rather than via viewer.loadSkin(url): with quick searches, an older
  // skin could otherwise finish last and win.
  useEffect(() => {
    if (!viewer) return;
    let cancelled = false;
    const show = (url, onFail) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (!cancelled) viewer.loadSkin(img, { model: SKIN_MODELS[model] ?? "auto-detect" });
      };
      img.onerror = () => {
        if (!cancelled) onFail?.();
      };
      img.src = url;
    };
    show(skinUrl, () => show(DEFAULT_SKIN_URL));
    return () => {
      cancelled = true;
    };
  }, [viewer, skinUrl, model]);

  usePlayerOutfit(viewer, { outfit, capeHash });

  return (
    <div className="wardrobe__stage">
      <canvas
        ref={canvasRef}
        className="wardrobe__canvas"
        width={300}
        height={420}
        role="img"
        aria-label="Drehbares 3D-Modell mit der gewählten Rüstung und dem gewählten Cape"
      />
      <p className="wardrobe__stage-hint" aria-hidden="true">
        Ziehen zum Drehen · Mausrad zum Zoomen
      </p>
    </div>
  );
}

/* --- profile tab -------------------------------------------------------------- */

function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(id);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" className="wardrobe-copy" onClick={copy} aria-label={`${label} kopieren`}>
      <span aria-live="polite">{copied ? "Kopiert" : "Kopieren"}</span>
    </button>
  );
}

function PlayerSearch({ search, inputRef, visitor, ownerName }) {
  const [draft, setDraft] = useState(search.query);

  function submit(e) {
    e.preventDefault();
    const query = draft.trim();
    if (query) search.search(query);
  }

  function backToOwner() {
    search.reset();
    setWalkerVisitor(null);
    setDraft("");
    inputRef.current?.focus();
  }

  const messages = {
    loading: "Suche …",
    invalid: "Das passt nicht: Namen haben bis zu 16 Buchstaben, Zahlen oder _, eine UUID hat 32 Zeichen.",
    notfound: `Kein Java-Spieler „${search.query}“ gefunden. Bedrock-Namen gehen hier nicht.`,
    error: "Die Suche ist gerade nicht erreichbar. Versuch es gleich noch einmal.",
    // only while the 3D world is really drawing (not lost / given up / skipped)
    ready:
      visitor &&
      (document.documentElement.classList.contains("world-on")
        ? `Profil von ${visitor.name}. Dein Skin läuft jetzt den Weg zum Schrein entlang.`
        : `Profil von ${visitor.name}`),
  };
  const problem = ["invalid", "notfound", "error"].includes(search.status);

  return (
    <form className="player-search" role="search" onSubmit={submit} noValidate>
      <div className="player-search__head">
        <label className="wardrobe-group__label" htmlFor="playerSearch">
          Dein Profil ansehen
        </label>
        {visitor && (
          <button type="button" className="wardrobe-link-btn" onClick={backToOwner}>
            Zurück zu {ownerName}
          </button>
        )}
      </div>
      <div className="player-search__row">
        <input
          ref={inputRef}
          id="playerSearch"
          className="player-search__input"
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={64}
          placeholder="Minecraft-Name oder UUID"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <button type="submit" className="btn btn--small">
          Suchen
        </button>
      </div>
      <p className="wardrobe-hint player-search__status" role="status" data-problem={problem || undefined}>
        {messages[search.status] || "Nur Java Edition. Die Suche läuft über playerdb.co und minetools.eu."}
      </p>
    </form>
  );
}

function ProfileTab({ name, status, profile, created, capes, capeHash, onCapeChange, search, searchInputRef, visitor, ownerName }) {
  const uuid = profile?.uuid;
  const worn = capes.find((c) => c.active);
  const wornName = worn && capeNameForHash(worn.hash);
  const nameMcUrl = `https://namemc.com/profile/${encodeURIComponent(uuid || name)}`;

  return (
    <div className="wardrobe-profile">
      <PlayerSearch search={search} inputRef={searchInputRef} visitor={visitor} ownerName={ownerName} />

      {status === "loading" && <p className="wardrobe-note">Lade Profil von Mojang …</p>}
      {status === "error" && (
        <p className="wardrobe-note">
          Live-Daten sind gerade nicht erreichbar{uuid ? " — die UUID kommt aus der Seite selbst." : "."}
        </p>
      )}

      <dl className="wardrobe-facts">
        <div className="wardrobe-facts__row">
          <dt>UUID</dt>
          <dd>
            {uuid ? (
              <>
                <code className="wardrobe-facts__code">{uuid}</code>
                <CopyButton text={uuid} label="UUID" />
              </>
            ) : (
              "—"
            )}
          </dd>
        </div>
        {uuid && (
          <div className="wardrobe-facts__row">
            <dt>Ohne Striche</dt>
            <dd>
              <code className="wardrobe-facts__code">{uuid.replace(/-/g, "")}</code>
              <CopyButton text={uuid.replace(/-/g, "")} label="UUID ohne Striche" />
            </dd>
          </div>
        )}
        {status === "ready" && (
          <div className="wardrobe-facts__row">
            <dt>Skin-Modell</dt>
            <dd>
              {!profile?.model
                ? "Standard-Skin"
                : profile.model === "slim"
                  ? "Schlank (Alex, 3 px Arme)"
                  : "Klassisch (Steve, 4 px Arme)"}
            </dd>
          </div>
        )}
        {created && (
          <div className="wardrobe-facts__row">
            <dt>Konto erstellt</dt>
            <dd>{created}</dd>
          </div>
        )}
      </dl>

      <fieldset className="wardrobe-group">
        <legend className="wardrobe-group__label">
          Capes{" "}
          {status === "ready" && (
            <span className="wardrobe-group__value">
              Trägt gerade {!worn ? "kein Cape" : wornName ? `${wornName}-Cape` : "ein Cape"}
            </span>
          )}
        </legend>
        {(!visitor || capes.length > 0) && (
          <>
            <p className="wardrobe-hint">
              {visitor
                ? "Mojang zeigt öffentlich nur das Cape, das gerade getragen wird."
                : "Antippen, um ein Cape am Modell anzuprobieren."}
            </p>
            <div className="cape-list">
              {capes.map((cape) => (
                <label key={cape.name} className="cape-option" data-disabled={!cape.hash || undefined}>
                  <input
                    type="radio"
                    name="wardrobe-cape"
                    className="sr-only"
                    checked={Boolean(cape.hash) && capeHash === cape.hash}
                    disabled={!cape.hash}
                    onChange={() => onCapeChange(cape.hash)}
                  />
                  <span
                    className="cape-option__thumb"
                    style={cape.hash ? { backgroundImage: `url(${capeTextureUrl(cape.hash)})` } : undefined}
                    aria-hidden="true"
                  />
                  <span className="cape-option__name">{cape.name}</span>
                </label>
              ))}
              <label className="cape-option">
                <input
                  type="radio"
                  name="wardrobe-cape"
                  className="sr-only"
                  checked={!capeHash}
                  onChange={() => onCapeChange(null)}
                />
                <span className="cape-option__thumb cape-option__thumb--none" aria-hidden="true" />
                <span className="cape-option__name">Ohne Cape</span>
              </label>
            </div>
          </>
        )}
      </fieldset>

      <p className="wardrobe-links">
        <a href={nameMcUrl} target="_blank" rel="noopener">
          NameMC-Profil
        </a>
        {profile?.skinUrl && (
          <a href={profile.skinUrl} target="_blank" rel="noopener">
            Skin-Datei (PNG)
          </a>
        )}
        {worn?.hash && (
          <a href={capeTextureUrl(worn.hash)} target="_blank" rel="noopener">
            Cape-Datei (PNG)
          </a>
        )}
      </p>
    </div>
  );
}

/* --- armor tab ---------------------------------------------------------------- */

const noop = () => {};
const ALL_PIECES = "all";
const ACTIONS = "actions";
const ENCHANTED_BOOK_ICON = "assets/mc/items/enchanted_book.png";
const RED_DYE_ICON = DYES.find((d) => d.id === "red").icon;

const pickRandom = (list) => list[Math.floor(Math.random() * list.length)];
const wearing = (piece) => piece.material ?? DEFAULT_ARMOR_MATERIAL;

// The table's columns. `applies`: the pieces the column means anything for.
// `pick`: the piece with a new value. Nothing in here is locked, and every pick
// shows on the model: a template or ore picked for an empty slot puts that one
// piece on along with it, and a dye turns it into leather.
const COLUMNS = [
  {
    id: "material",
    title: "Teil",
    key: "material",
    rollLabel: "Material würfeln",
    face: 4,
    applies: () => true,
    pick: (p, material) => ({ ...p, material }),
    random: () => pickRandom(ARMOR_MATERIALS).id,
  },
  {
    id: "dye",
    title: "Farbe",
    key: "color",
    rollLabel: "Farbe würfeln",
    face: 4,
    applies: (p) => p.material === "leather",
    pick: (p, color) => ({ ...p, material: "leather", color }),
    random: () => pickRandom(DYES).color,
  },
  {
    id: "pattern",
    title: "Vorlage",
    key: "trimPattern",
    rollLabel: "Vorlage würfeln",
    face: 5,
    applies: (p) => p.material,
    pick: (p, trimPattern) => (trimPattern ? { ...p, material: wearing(p), trimPattern } : { ...p, trimPattern: null }),
    random: () => pickRandom(TRIM_PATTERNS).id,
  },
  {
    id: "trim",
    title: "Erz",
    key: "trimMaterial",
    rollLabel: "Erz würfeln",
    face: 3,
    applies: (p) => p.material && p.trimPattern,
    pick: (p, trimMaterial) => ({
      ...p,
      material: wearing(p),
      trimPattern: p.trimPattern ?? TRIM_PATTERNS[0].id,
      trimMaterial,
    }),
    random: () => pickRandom(TRIM_MATERIALS).id,
  },
];

// What a column shows for one row: `idle` when it means nothing for these pieces,
// `mixed` when the set row's pieces disagree, otherwise the shared `value`.
function readCell(column, pieces) {
  const scope = pieces.filter((p) => column.applies(p));
  if (scope.length === 0) return { idle: true };
  const value = scope[0][column.key];
  return scope.every((p) => p[column.key] === value) ? { value } : { mixed: true };
}

function cellText(column, { idle, mixed, value }, slotId) {
  if (mixed) return "gemischt";
  if (column.id === "material") {
    if (!value) return "nichts angelegt";
    return slotId ? armorItemName(value, slotId) : ARMOR_MATERIALS.find((m) => m.id === value).name;
  }
  if (column.id === "dye") {
    if (idle) return "nur Leder lässt sich färben";
    return DYES.find((d) => d.color === value)?.name ?? (value === DEFAULT_LEATHER_COLOR ? "ungefärbt" : "eigene Farbe");
  }
  if (column.id === "pattern") return TRIM_PATTERNS.find((p) => p.id === value)?.name ?? "kein Besatz";
  return TRIM_MATERIALS.find((m) => m.id === value)?.name ?? "noch keine Vorlage";
}

function pieceSummary(piece, slot) {
  if (!piece.material) return `${slot.name}: nichts angelegt`;
  const pattern = TRIM_PATTERNS.find((p) => p.id === piece.trimPattern);
  const ore = pattern && TRIM_MATERIALS.find((m) => m.id === piece.trimMaterial);
  return [armorItemName(piece.material, slot.id), pattern?.name, ore?.name, piece.enchanted && "verzaubert"]
    .filter(Boolean)
    .join(" · ");
}

function ItemIcon({ src, size = 48, ghost, enchanted }) {
  const className = ["pixelated", ghost && "armor-icon--ghost", enchanted && "armor-icon--enchanted"].filter(Boolean).join(" ");
  return <img className={className} src={src} width={size} height={size} alt="" draggable={false} />;
}

function CellArt({ column, pieces, slotId }) {
  // the set row's first cell always shows all four pieces at a glance
  if (column.id === "material" && !slotId) {
    return (
      <span className="armor-mosaic">
        {ARMOR_SLOTS.map((s, i) => (
          <ItemIcon
            key={s.id}
            size={24}
            src={armorItemIcon(wearing(pieces[i]), s.id)}
            ghost={!pieces[i].material}
            enchanted={pieces[i].material && pieces[i].enchanted}
          />
        ))}
      </span>
    );
  }

  const { idle, mixed, value } = readCell(column, pieces);
  if (mixed) return <span className="armor-cell__mixed">gemischt</span>;

  if (column.id === "material") {
    return <ItemIcon src={armorItemIcon(value ?? DEFAULT_ARMOR_MATERIAL, slotId)} ghost={!value} enchanted={value && pieces[0].enchanted} />;
  }
  if (column.id === "dye") {
    if (idle) return <ItemIcon src={RED_DYE_ICON} ghost />;
    const dye = DYES.find((d) => d.color === value);
    return dye ? <ItemIcon src={dye.icon} /> : <span className="armor-cell__swatch" style={{ background: value }} />;
  }
  if (column.id === "pattern") {
    return <ItemIcon src={TRIM_PATTERNS.find((p) => p.id === value)?.icon ?? TRIM_PATTERNS[0].icon} ghost={!value} />;
  }
  // no template yet: the ore this piece would get, as an outline
  return <ItemIcon src={TRIM_MATERIALS.find((m) => m.id === (value ?? pieces[0].trimMaterial)).icon} ghost={idle} />;
}

function IconOption({ name, checked, onPick, icon, label }) {
  return (
    <label className="mc-option" title={label}>
      {/* onClick, not onChange: a radio that is already selected fires no change,
          and picking it again has to work (the remembered template after taking
          the piece off, the default gold trim on a first visit). */}
      <input type="radio" name={name} className="sr-only" checked={checked} onClick={onPick} onChange={noop} />
      {/* not draggable: a mouse moving a few px during the click would drag the
          icon instead, and the click would be lost */}
      <img className="pixelated" src={icon} width="32" height="32" alt="" draggable={false} />
      <span className="sr-only">{label}</span>
    </label>
  );
}

function ArmorOptions({ column, pieces, slotId, onPick }) {
  const cell = readCell(column, pieces);
  // idle counts as "none": an empty slot has no template on either
  const current = cell.idle ? null : cell.value;
  const option = (id, icon, label) => (
    <IconOption
      key={id ?? "none"}
      name={`armor-${column.id}`}
      checked={current === id}
      onPick={() => onPick(id)}
      icon={icon}
      label={label}
    />
  );

  if (column.id === "material") {
    return (
      <div className="mc-options">
        {option(null, BARRIER_ICON, "Keine Rüstung")}
        {ARMOR_MATERIALS.map((m) => option(m.id, armorItemIcon(m.id, slotId ?? "chest"), slotId ? armorItemName(m.id, slotId) : m.name))}
      </div>
    );
  }
  if (column.id === "pattern") {
    return (
      <div className="mc-options">
        {option(null, BARRIER_ICON, "Kein Besatz")}
        {TRIM_PATTERNS.map((p) => option(p.id, p.icon, p.name))}
      </div>
    );
  }
  if (column.id === "trim") {
    return <div className="mc-options">{TRIM_MATERIALS.map((m) => option(m.id, m.icon, m.name))}</div>;
  }
  return (
    <>
      <div className="mc-options">{DYES.map((d) => option(d.color, d.icon, d.name))}</div>
      <div className="armor-options__custom">
        <input
          type="color"
          className="wardrobe-color"
          title="Eigene Farbe"
          aria-label="Eigene Farbe"
          value={cell.value ?? DEFAULT_LEATHER_COLOR}
          onChange={(e) => onPick(e.target.value)}
        />
        <button type="button" className="wardrobe-link-btn" onClick={() => onPick(DEFAULT_LEATHER_COLOR)}>
          Ungefärbt
        </button>
      </div>
      {cell.idle && <p className="wardrobe-hint armor-options__note">Nur Leder lässt sich färben. Ein Farbstoff macht daraus Leder.</p>}
    </>
  );
}

const DIE_PIPS = {
  1: [[12, 12]],
  2: [[7, 7], [17, 17]],
  3: [[6, 6], [12, 12], [18, 18]],
  4: [[7, 7], [17, 7], [7, 17], [17, 17]],
  5: [[6, 6], [18, 6], [12, 12], [6, 18], [18, 18]],
  6: [[7, 6], [17, 6], [7, 12], [17, 12], [7, 18], [17, 18]],
};

function ArmorDie({ face: firstFace, label, onRoll }) {
  const [{ face, rolls }, setDie] = useState({ face: firstFace, rolls: 0 });

  function roll() {
    setDie({ face: 1 + Math.floor(Math.random() * 6), rolls: rolls + 1 });
    onRoll();
  }

  return (
    <button type="button" className="armor-die" aria-label={label} title={label} onClick={roll}>
      {/* a new key per roll restarts the tumble animation */}
      <svg key={rolls} data-rolled={rolls > 0 || undefined} viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
        {DIE_PIPS[face].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="2.2" />
        ))}
      </svg>
    </button>
  );
}

function ArmorTab({ armor, onArmorChange, cell, onCellChange }) {
  // The icons say little on their own, so the line below names the one under the mouse.
  const [hovered, setHovered] = useState(null);
  const optionsRef = useRef(null);

  function onPointerOver(e) {
    const title = e.pointerType === "mouse" && e.target.closest("[title]")?.title;
    if (title) setHovered(title);
  }

  const allPieces = ARMOR_SLOTS.map((s) => armor[s.id]);
  const piecesOf = (row) => (row === ALL_PIECES ? allPieces : [armor[row]]);
  const slotOf = (row) => (row === ALL_PIECES ? null : row);
  const rowName = (row) => (row === ALL_PIECES ? "Ganzes Set" : ARMOR_SLOTS.find((s) => s.id === row).name);

  function changeRow(row, change) {
    onArmorChange(Object.fromEntries(ARMOR_SLOTS.map(({ id }) => [id, row === ALL_PIECES || row === id ? change(armor[id]) : armor[id]])));
  }

  // A die re-rolls what its column means something for. If that's nothing yet
  // (no leather to dye), it dresses all four, so a roll never does nothing.
  function roll(column) {
    const scope = allPieces.some((p) => column.applies(p)) ? allPieces.filter((p) => column.applies(p)) : allPieces;
    changeRow(ALL_PIECES, (p) => (scope.includes(p) ? column.pick(p, column.random()) : p));
  }

  function enchantment(row) {
    const pieces = piecesOf(row);
    const worn = pieces.filter((p) => p.material);
    return { scope: worn.length ? worn : pieces, on: worn.length > 0 && worn.every((p) => p.enchanted) };
  }

  function toggleEnchantment(row) {
    const { scope, on } = enchantment(row);
    changeRow(row, (p) => (scope.includes(p) ? { ...p, material: wearing(p), enchanted: !on } : p));
  }

  function selectCell(next, e) {
    flushSync(() => onCellChange(next));
    const options = optionsRef.current;
    options.scrollIntoView({ block: "nearest" }); // they sit below the table on phones
    // a click with no pointer behind it came from the keyboard: carry on in the options
    if (e.detail === 0) (options.querySelector("input:checked") ?? options.querySelector("input, button"))?.focus();
  }

  function renderRow(row) {
    const pieces = piecesOf(row);
    const slotId = slotOf(row);
    const name = rowName(row);
    const actionsLabel = `${name}: Aktionen`;
    return (
      <div key={row} className="armor-row" role="group" aria-label={name}>
        {COLUMNS.map((column) => {
          const title = `${name}, ${column.title}: ${cellText(column, readCell(column, pieces), slotId)}`;
          return (
            <button
              key={column.id}
              type="button"
              className="armor-cell"
              aria-pressed={cell.row === row && cell.col === column.id}
              aria-controls="armor-options"
              aria-label={title}
              title={title}
              onClick={(e) => selectCell({ row, col: column.id }, e)}
            >
              <CellArt column={column} pieces={pieces} slotId={slotId} />
            </button>
          );
        })}
        <button
          type="button"
          className="armor-menu"
          aria-pressed={cell.row === row && cell.col === ACTIONS}
          aria-controls="armor-options"
          aria-label={actionsLabel}
          title={actionsLabel}
          onClick={(e) => selectCell({ row, col: ACTIONS }, e)}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M2 4h12M2 8h12M2 12h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    );
  }

  const pieces = piecesOf(cell.row);
  const slotId = slotOf(cell.row);
  const column = COLUMNS.find((c) => c.id === cell.col);
  const summary = slotId
    ? pieceSummary(armor[slotId], ARMOR_SLOTS.find((s) => s.id === slotId))
    : `Ganzes Set: ${allPieces.filter((p) => p.material).length} von ${ARMOR_SLOTS.length} Teilen angelegt`;
  const bookLabel = enchantment(ALL_PIECES).on ? "Verzauberung entfernen" : "Alles verzaubern";

  return (
    <div className="wardrobe-armor">
      <div className="armor-editor" onPointerOver={onPointerOver} onPointerLeave={() => setHovered(null)}>
        <div className="armor-table">
          <div className="armor-table__head" aria-hidden="true">
            {COLUMNS.map((c) => (
              <span key={c.id}>{c.title}</span>
            ))}
          </div>
          <div className="armor-table__group">{renderRow(ALL_PIECES)}</div>
          <div className="armor-table__group">{ARMOR_SLOTS.map((s) => renderRow(s.id))}</div>
          <div className="armor-table__foot">
            {COLUMNS.map((c) => (
              <ArmorDie key={c.id} face={c.face} label={c.rollLabel} onRoll={() => roll(c)} />
            ))}
            <button
              type="button"
              className="armor-book"
              aria-pressed={enchantment(ALL_PIECES).on}
              aria-label={bookLabel}
              title={bookLabel}
              onClick={() => toggleEnchantment(ALL_PIECES)}
            >
              <img className="pixelated" src={ENCHANTED_BOOK_ICON} width="32" height="32" alt="" draggable={false} />
            </button>
          </div>
        </div>

        <div className="armor-options" id="armor-options" ref={optionsRef}>
          <p className="armor-options__title">
            {rowName(cell.row)}: {column?.title ?? "Aktionen"}
          </p>
          {column ? (
            <ArmorOptions
              column={column}
              pieces={pieces}
              slotId={slotId}
              onPick={(value) => changeRow(cell.row, (p) => column.pick(p, value))}
            />
          ) : (
            // none of these ever disappear or disable: that would drop the
            // keyboard focus out of the dialog
            <div className="armor-options__actions">
              <button type="button" className="btn btn--small" onClick={() => toggleEnchantment(cell.row)}>
                {enchantment(cell.row).on ? "Verzauberung entfernen" : "Verzaubern"}
              </button>
              {slotId && (
                <button
                  type="button"
                  className="btn btn--small"
                  onClick={() => onArmorChange(Object.fromEntries(ARMOR_SLOTS.map((s) => [s.id, armor[slotId]])))}
                >
                  Auf alle Teile
                </button>
              )}
              <button type="button" className="btn btn--small" onClick={() => changeRow(cell.row, (p) => ({ ...p, trimPattern: null }))}>
                Besatz entfernen
              </button>
              <button
                type="button"
                className="btn btn--small"
                onClick={() => (slotId ? changeRow(slotId, (p) => ({ ...p, material: null })) : onArmorChange(EMPTY_ARMOR))}
              >
                {slotId ? "Ablegen" : "Alles ablegen"}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="armor-foot">
        <p className="armor-info" role="status">
          {hovered ?? summary}
        </p>
      </div>
    </div>
  );
}
