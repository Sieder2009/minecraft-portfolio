import { useEffect, useMemo, useRef, useState } from "react";
import SectionHeading from "./SectionHeading.jsx";
import { useReveal } from "../hooks/useReveal.js";
import { prefersReducedMotion } from "../lib/animation.js";
import { DURATION_SCALE, ITEMS, POTION_GROUPS, POTIONS, SHOPPING_LIST } from "../data/potions.js";
import "../styles/potions.css";

// Icons and GUI sprites copied from the game by scripts/extract-potion-textures.mjs
const ICONS = "assets/mc/brewing/";
const STORAGE_KEY = "affenmal.brauliste";
// The game brews for 20 seconds; the demo only takes a breath.
const BREW_MS = 1800;
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI"];
const FORM_NAME = { potion: "Trank", splash: "Wurftrank", lingering: "Verweiltrank", arrow: "Pfeil" };
const BY_ID = Object.fromEntries(POTIONS.map((potion) => [potion.id, potion]));
const LIST_TOTAL = SHOPPING_LIST.reduce((sum, group) => sum + group.items.length, 0);
const UPGRADES = [
  { id: "long", label: "Länger", add: "redstone" },
  { id: "strong", label: "Stärker", add: "glowstone_dust" },
  { id: "splash", label: "Wurftrank", add: "gunpowder" },
  { id: "lingering", label: "Verweiltrank", add: "dragon_breath" },
];

const itemIcon = (id) => `${ICONS}${ITEMS[id].icon ?? id}.png`;
// Water and the Awkward Potion share the plain blue bottle.
const potionIcon = (key, form = "potion") => `${ICONS}potion/${form}-${BY_ID[key] ? key : "water"}.png`;

function bottleName({ key, form = "potion" }) {
  if (key === "water") return "Wasserflasche";
  if (key === "awkward") return "Seltsamer Trank";
  return `${FORM_NAME[form]} ${BY_ID[key].of}`;
}

// m:ss in whole seconds, rounded down like the game's tooltips
function formatTicks(ticks) {
  const seconds = Math.floor(ticks / 20);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function effectLine(effect, scale = 1) {
  const level = effect.level > 1 ? ` ${ROMAN[effect.level]}` : "";
  return `${effect.name}${level}${effect.ticks ? ` (${formatTicks(effect.ticks * scale)})` : ""}`;
}

// What the bottle says on hover in game, for a variant and a duration scale
function effectLines(potion, variant = "base", scale = 1) {
  return potion.effects[variant].map((effect) => ({ text: effectLine(effect, scale), bad: effect.bad }));
}

// The brewing path, then the upgrades the recipes allow for this potion.
function buildSteps(potion) {
  const steps = potion.path.map(([from, add, to], i) => ({
    id: `path-${i}`,
    from: { key: from },
    add,
    to: { key: to },
    next: i + 1 < potion.path.length ? `path-${i + 1}` : null,
  }));
  const base = { key: potion.id };
  const splash = { key: potion.id, form: "splash" };
  for (const variant of ["long", "strong"]) {
    if (!potion.effects[variant]) continue;
    const { add } = UPGRADES.find((u) => u.id === variant);
    steps.push({ id: variant, from: base, add, to: base, variant, next: null });
  }
  steps.push({ id: "splash", from: base, add: "gunpowder", to: splash, next: "lingering" });
  steps.push({ id: "lingering", from: splash, add: "dragon_breath", to: { key: potion.id, form: "lingering" }, next: null });
  return steps;
}

// The shopping-list entries one potion needs (stand, fuel, water, ingredients)
function needsOf(potion) {
  return [...new Set(["brewing_stand", "blaze_powder", "water_bottle", ...potion.path.map(([, add]) => add)])];
}

function loadOwned() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((id) => ITEMS[id]) : []);
  } catch {
    return new Set();
  }
}

function Slot({ src, alt = "", size }) {
  return (
    <span className={`brew-slot${size ? ` brew-slot--${size}` : ""}`}>
      <img src={src} alt={alt} width="16" height="16" loading="lazy" />
    </span>
  );
}

function Tooltip({ title, lines, info }) {
  return (
    <div className="brew-tip">
      <p className="brew-tip__name">{title}</p>
      {lines.map((line) => (
        <p key={line.text} className={line.bad ? "brew-tip__bad" : "brew-tip__good"}>
          {line.text}
        </p>
      ))}
      {info && <p className="brew-tip__info">{info}</p>}
    </div>
  );
}

// The brewing stand screen: the game's own texture with the items laid on its
// slots, the progress arrow and the bubbles as in BrewingStandScreen.
function BrewingStand({ step, phase, fuel }) {
  const bottle = phase === "done" ? step.to : step.from;
  const name = bottleName(bottle);
  const fuelPx = Math.ceil((18 * fuel) / 20);
  return (
    <div className={`brew-gui is-${phase}`} role="group" aria-label="Braustand" style={{ "--brew-ms": `${BREW_MS}ms` }}>
      <img className="brew-gui__bg" src={`${ICONS}gui/brewing_stand.png`} alt="" />
      <span className="brew-gui__title" aria-hidden="true">
        Braustand
      </span>
      <img className="brew-gui__item brew-gui__item--fuel" src={itemIcon("blaze_powder")} alt="Brennstoff: Lohenstaub" />
      <span className="brew-gui__fuel" style={{ width: `${(fuelPx / 176) * 100}%` }}>
        <img src={`${ICONS}gui/fuel_length.png`} alt="" />
      </span>
      {phase !== "done" && (
        <img
          className="brew-gui__item brew-gui__item--ingredient"
          src={itemIcon(step.add)}
          alt={`Zutat: ${ITEMS[step.add].name}`}
        />
      )}
      <span className="brew-gui__bubbles">
        <img src={`${ICONS}gui/bubbles.png`} alt="" />
      </span>
      <span className="brew-gui__arrow">
        <img src={`${ICONS}gui/brew_progress.png`} alt="" />
      </span>
      {[0, 1, 2].map((i) => (
        <img
          key={`${i}-${bottle.key}-${bottle.form}-${phase === "done"}`}
          className={`brew-gui__item brew-gui__item--bottle brew-gui__item--b${i}`}
          src={potionIcon(bottle.key, bottle.form)}
          alt={i === 0 ? `3× ${name}` : ""}
        />
      ))}
    </div>
  );
}

export default function PotionSection({ level }) {
  const [ref, visible] = useReveal();
  const [owned, setOwned] = useState(loadOwned);
  const [potionId, setPotionId] = useState("strength");
  const [stepId, setStepId] = useState("path-0");
  const [phase, setPhase] = useState("ready"); // ready → brewing → done
  const [fuel, setFuel] = useState(20);
  const timer = useRef(0);

  const potion = BY_ID[potionId];
  const steps = useMemo(() => buildSteps(potion), [potion]);
  const step = steps.find((s) => s.id === stepId) ?? steps[0];
  const pathSteps = steps.filter((s) => s.id.startsWith("path-"));
  const nextStep = step.next ? steps.find((s) => s.id === step.next) : null;
  const needs = needsOf(potion);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...owned]));
    } catch {
      // private mode and the like: the list just isn't remembered
    }
  }, [owned]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function toggleOwned(id) {
    setOwned((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function goTo(id) {
    window.clearTimeout(timer.current);
    setStepId(id);
    setPhase("ready");
  }

  function choosePotion(id) {
    setPotionId(id);
    goTo("path-0");
  }

  function brew() {
    // one blaze powder lasts 20 brews, then the next one is burnt
    setFuel((f) => (f === 0 ? 19 : f - 1));
    if (prefersReducedMotion) {
      setPhase("done");
      return;
    }
    setPhase("brewing");
    timer.current = window.setTimeout(() => setPhase("done"), BREW_MS);
  }

  const pathIndex = pathSteps.indexOf(step);
  const stepTitle =
    pathIndex >= 0
      ? `Schritt ${pathIndex + 1} von ${pathSteps.length}`
      : UPGRADES.find((u) => u.id === step.id).label;
  let status = `3× ${bottleName(step.from)} + ${ITEMS[step.add].name}`;
  if (phase === "brewing") status = "Braut …";
  if (phase === "done") {
    const variant = step.variant ? `: ${effectLines(potion, step.variant).map((l) => l.text).join(", ")}` : "";
    status = `Fertig: 3× ${bottleName(step.to)}${variant}`;
  }

  let action = { label: "Brauen", run: brew };
  if (phase === "brewing") action = { label: "Braut …", run: null };
  if (phase === "done") {
    action = nextStep
      ? { label: `Weiter: + ${ITEMS[nextStep.add].name}`, run: () => goTo(nextStep.id) }
      : { label: "Von vorn", run: () => goTo("path-0") };
  }

  const ownedCount = owned.size;
  const ownedNeeds = needs.filter((id) => owned.has(id)).length;

  return (
    <section
      id="traenke"
      ref={ref}
      className={`section brew reveal ${visible ? "is-visible" : ""}`}
      aria-labelledby="traenke-h"
    >
      <div className="section__inner">
        <SectionHeading level={level} id="traenke-h">
          Tränke
        </SectionHeading>
        <p className="brew-intro">
          Alles, was du für jeden Trank brauchst: erst die Zutaten sammeln und abhaken, dann einen Trank wählen und im
          Braustand Schritt für Schritt brauen.
        </p>

        <div className="brew-part" role="group" aria-labelledby="brauliste-h">
          <div className="brew-list__head">
            <h3 className="brew-part__title" id="brauliste-h">
              Einkaufsliste
            </h3>
            <div className="brew-xp">
              <span className="brew-xp__level" aria-hidden="true">
                {ownedCount}
              </span>
              <span
                className="brew-xp__bar"
                role="progressbar"
                aria-label="Abgehakt"
                aria-valuemin={0}
                aria-valuemax={LIST_TOTAL}
                aria-valuenow={ownedCount}
              >
                <img src={`${ICONS}gui/experience_bar_background.png`} alt="" />
                <img
                  className="brew-xp__fill"
                  src={`${ICONS}gui/experience_bar_progress.png`}
                  alt=""
                  style={{ clipPath: `inset(0 ${100 - (ownedCount / LIST_TOTAL) * 100}% 0 0)` }}
                />
              </span>
              <p className="brew-xp__text">
                {ownedCount} von {LIST_TOTAL} abgehakt
                {ownedCount > 0 && (
                  <button type="button" className="brew-link" onClick={() => setOwned(new Set())}>
                    Liste leeren
                  </button>
                )}
              </p>
            </div>
          </div>

          {SHOPPING_LIST.map((group) => (
            <div key={group.id} className="brew-list__group">
              <h4 className="brew-label">{group.title}</h4>
              <ul className="brew-list">
                {group.items.map((id) => {
                  const has = owned.has(id);
                  return (
                    <li key={id}>
                      <label className={`brew-check${has ? " is-owned" : ""}`}>
                        <input type="checkbox" checked={has} onChange={() => toggleOwned(id)} />
                        <Slot src={itemIcon(id)} />
                        <span className="brew-check__text">
                          <span className="brew-check__name">{ITEMS[id].name}</span>
                          <span className="brew-check__source">{ITEMS[id].source}</span>
                        </span>
                        <span className="brew-check__box" aria-hidden="true" />
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <div className="brew-part" role="group" aria-labelledby="brauwege-h">
          <h3 className="brew-part__title" id="brauwege-h">
            Brauwege
          </h3>
          <p className="brew-part__lead">
            Ein Brauvorgang dauert 20 Sekunden und braut bis zu drei Flaschen auf einmal, ein Lohenstaub reicht für 20
            Vorgänge.
          </p>

          <div className="brew-lab">
            <div className="brew-picker">
              {POTION_GROUPS.map((group) => (
                <div key={group.id} className="brew-picker__group">
                  <h4 className="brew-label">{group.title}</h4>
                  <ul className="brew-picker__list">
                    {POTIONS.filter((p) => p.group === group.id).map((p) => {
                      const ready = needsOf(p).every((id) => owned.has(id));
                      const keys = p.path.map(([, add]) => add).filter((id) => id !== "nether_wart");
                      return (
                        <li key={p.id}>
                          <button
                            type="button"
                            className="brew-pick"
                            aria-pressed={p.id === potionId}
                            onClick={() => choosePotion(p.id)}
                          >
                            <Slot src={potionIcon(p.id)} />
                            <span className="brew-pick__label">
                              {p.label}
                              {ready && <span className="sr-only"> (alles abgehakt)</span>}
                            </span>
                            <span className="brew-pick__keys" aria-hidden="true">
                              {keys.map((id) => (
                                <img key={id} src={itemIcon(id)} alt="" width="16" height="16" />
                              ))}
                            </span>
                            {ready && <span className="brew-pick__ready" aria-hidden="true" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>

            <div className="brew-detail">
              <div className="brew-hover">
                <Slot src={potionIcon(potion.id)} size="big" />
                <Tooltip title={`Trank ${potion.of}`} lines={effectLines(potion)} info={potion.info} />
              </div>

              <div className="brew-bench" id="braustand">
                <BrewingStand step={step} phase={phase} fuel={fuel} />
                <div className="brew-controls">
                  <p className="brew-controls__step">{stepTitle}</p>
                  <p className="brew-controls__status" role="status" aria-live="polite">
                    {status}
                  </p>
                  <button
                    type="button"
                    className="brew-mcbtn"
                    onClick={action.run ?? undefined}
                    disabled={!action.run}
                  >
                    {action.label}
                  </button>
                </div>
              </div>

              <h4 className="brew-label" id="brauweg-h">
                Brauweg
              </h4>
              <ol className="brew-steps" aria-labelledby="brauweg-h">
                {pathSteps.map((s, i) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className="brew-row"
                      aria-pressed={s.id === step.id}
                      onClick={() => goTo(s.id)}
                    >
                      <span className="brew-row__num">{i + 1}</span>
                      <span className="brew-row__icons" aria-hidden="true">
                        <Slot src={potionIcon(s.from.key)} />
                        <span className="brew-row__op">+</span>
                        <Slot src={itemIcon(s.add)} />
                        <span className="brew-row__op">→</span>
                        <Slot src={potionIcon(s.to.key)} />
                      </span>
                      <span className="brew-row__text">
                        {bottleName(s.from)} + {ITEMS[s.add].name} → <strong>{bottleName(s.to)}</strong>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>

              <h4 className="brew-label" id="aufwerten-h">
                Aufwerten
              </h4>
              <ul className="brew-ups" aria-labelledby="aufwerten-h">
                {UPGRADES.map((u) => {
                  const target = steps.find((s) => s.id === u.id);
                  if (!target) {
                    return (
                      <li key={u.id} className="brew-up is-off">
                        <Slot src={itemIcon(u.add)} />
                        <span className="brew-up__text">
                          <span className="brew-up__label">{u.label}</span>
                          <span className="brew-up__with">+ {ITEMS[u.add].name}</span>
                          <span className="brew-up__lines">geht bei diesem Trank nicht</span>
                        </span>
                      </li>
                    );
                  }
                  const lines = effectLines(potion, target.variant ?? "base", DURATION_SCALE[target.to.form ?? "potion"]);
                  return (
                    <li key={u.id}>
                      <button
                        type="button"
                        className="brew-up"
                        aria-pressed={u.id === step.id}
                        onClick={() => goTo(u.id)}
                      >
                        <Slot src={itemIcon(u.add)} />
                        <span className="brew-up__text">
                          <span className="brew-up__label">{u.label}</span>
                          <span className="brew-up__with">+ {ITEMS[u.add].name}</span>
                          <span className="brew-up__lines">
                            {lines.map((l) => (
                              <span key={l.text}>{l.text}</span>
                            ))}
                          </span>
                        </span>
                        <Slot src={potionIcon(potion.id, target.to.form)} />
                      </button>
                    </li>
                  );
                })}
                <li className="brew-up is-static">
                  <Slot src={itemIcon("arrow")} />
                  <span className="brew-up__text">
                    <span className="brew-up__label">Getränkte Pfeile</span>
                    <span className="brew-up__with">Werkbank: 8 Pfeile um 1 Verweiltrank</span>
                    <span className="brew-up__lines">
                      {effectLines(potion, "base", DURATION_SCALE.arrow).map((l) => (
                        <span key={l.text}>{l.text}</span>
                      ))}
                    </span>
                  </span>
                  <Slot src={potionIcon(potion.id, "arrow")} />
                </li>
              </ul>

              {potion.tip && <p className="brew-hint">{potion.tip}</p>}

              <div className="brew-needs">
                <h4 className="brew-label">
                  Dafür brauchst du{" "}
                  <span className="brew-needs__count">
                    {ownedNeeds} von {needs.length} abgehakt
                  </span>
                </h4>
                <ul className="brew-needs__list">
                  {needs.map((id) => (
                    <li key={id} className={owned.has(id) ? "is-owned" : ""}>
                      <Slot src={itemIcon(id)} />
                      {ITEMS[id].name}
                      {owned.has(id) && <span className="sr-only"> (abgehakt)</span>}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <p className="brew-note">
            Stand: Minecraft Java 26.3, Rezepte, Wirkdauern und Farben direkt aus den Spieldateien. Viele Zutaten machen
            aus Wasser nur einen nutzlosen Gewöhnlichen Trank (Leuchtsteinstaub einen Dickflüssigen), direkt wirkt nur
            das Fermentierte Spinnenauge. Den Trank des Glücks kann man nicht brauen.
          </p>
        </div>
      </div>
    </section>
  );
}
