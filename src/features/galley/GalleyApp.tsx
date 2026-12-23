import { crewEnabled } from '../crew/enabled';
import { useState, useEffect, useCallback } from 'react';
import { calculateDistribution, parseWholeCount } from '../../utils/distribution';
import { DEFAULT_CART_NAMES, INITIAL_OPTIONS } from '../../constants';
import type { Cart, DistributionResult, Excess, MealOption } from '../../types';

import { loadPlan, loadSettings, save, type AppSettings, type Plan } from './storage';

// ── Sub-view imports ──────────────────────────────────────
import { NpHeader }       from '../../components/NpHeader';
import { CrewRoom } from '../crew/CrewRoom';
import { invite } from '../crew/useRoom';
import { BottomNav }      from '../../components/BottomNav';
import { WelcomeView }    from '../../components/WelcomeView';
import { MealInputView }  from '../../components/MealInputView';
import { ResultsView }    from '../../components/ResultsView';
import { LearnView }      from '../../components/LearnView';
import { SettingsView }   from '../../components/SettingsView';

// ── Types ─────────────────────────────────────────────────
export type Tab = 'crew' | 'calculate' | 'learn' | 'settings';
export type CalcStep = 'welcome' | 'input' | 'results';

function withDefaultNames(names: Record<number, string>, count: number) {
  const next = { ...names };
  const taken = new Set(Object.values(names).map(name => name.trim().toUpperCase()));
  DEFAULT_CART_NAMES.slice(0, count).forEach((name, index) => {
    if (!next[index + 1] && !taken.has(name)) next[index + 1] = name;
  });
  return next;
}

export const GalleyApp: React.FC = () => {
  // ── Navigation ──────────────────────────────────────────
  const [unread, setUnread] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>(invite ? 'crew' : 'calculate');
  const [calcStep, setCalcStep] = useState<CalcStep>('welcome');

  // ── Settings ────────────────────────────────────────────
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [savedPlan, setSavedPlan] = useState<Plan | null>(loadPlan);
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    if (!save('galley.settings.v1', settings)) setStorageError(true);
  }, [settings]);

  // ── Calculator data ──────────────────────────────────────
  const [numCarts, setNumCarts]       = useState<number>(4);
  const [options, setOptions]         = useState<MealOption[]>(INITIAL_OPTIONS);
  const [cartSpecials, setCartSpecials] = useState<Record<number, string>>({});
  const [cartNames, setCartNames]     = useState<Record<number, string>>({});
  const [cartRows, setCartRows]       = useState<Record<number, string>>({});

  // ── Results ──────────────────────────────────────────────
  const [carts, setCarts]             = useState<Cart[]>([]);
  const [excess, setExcess]           = useState<Excess | null>(null);
  const [calcError, setCalcError]     = useState<string | null>(null);

  // ── Dark mode effect ─────────────────────────────────────
  useEffect(() => {
    if (settings.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [settings.darkMode]);

  // Only save completed plans, including subsequent edits to names and rows.
  useEffect(() => {
    if (calcStep !== 'results') return;
    const plan = { savedAt: Date.now(), numCarts, options, cartSpecials, cartNames, cartRows };
    setSavedPlan(plan);
    if (!save('galley.plan.v1', plan)) setStorageError(true);
  }, [calcStep, numCarts, options, cartSpecials, cartNames, cartRows]);

  const restorePlan = (plan: Plan) => {
    setOptions(plan.options);
    setNumCarts(plan.numCarts);
    setCartSpecials(plan.cartSpecials);
    setCartNames(withDefaultNames(plan.cartNames, plan.numCarts));
    setCartRows(plan.cartRows);
    setCalcError(null);
    setCalcStep('input');
  };

  // ── Handle cart number selection → auto-advance ──────────
  const handleCartSelect = useCallback((n: number) => {
    setCartNames(prev => withDefaultNames(prev, n));
    setNumCarts(n);
    setCalcStep('input');
  }, []);

  // ── Handle calculate ─────────────────────────────────────
  const handleCalculate = useCallback(() => {
    setCalcError(null);
    try {
      const specials: Record<number, number> = {};
      for (let id = 1; id <= numCarts; id++) {
        specials[id] = parseWholeCount(cartSpecials[id] ?? '', `Cart ${id} SPML`);
      }
      const result: DistributionResult = calculateDistribution(
        options,
        specials,
        numCarts,
        settings.distStrategy,
        settings.mealsPerCart
      );
      setCarts(result.carts);
      setExcess(result.excess);
      setCalcStep('results');
    } catch (e) {
      setCalcError(e instanceof Error ? e.message : 'Invalid input. Please check all quantities.');
    }
  }, [options, cartSpecials, numCarts, settings.distStrategy, settings.mealsPerCart]);

  // ── Reset to welcome ─────────────────────────────────────
  const handleReset = useCallback(() => {
    setCalcStep('welcome');
    setSavedPlan(null);
    if (!save('galley.plan.v1', null)) setStorageError(true);
    setCarts([]);
    setExcess(null);
    setCalcError(null);
    setOptions(INITIAL_OPTIONS);
    setCartSpecials({});
    setCartNames({});
    setCartRows({});
  }, []);

  // ── Settings updater ─────────────────────────────────────
  const updateSetting = useCallback(<K extends keyof AppSettings>(key: K, val: AppSettings[K]) => {
    if (key !== 'darkMode') {
      setCalcError(null);
      if (calcStep === 'results') {
        setCalcStep('input');
        setCalcError('Settings changed. Review quantities and calculate again.');
      }
    }
    setSettings(prev => ({ ...prev, [key]: val }));
  }, [calcStep]);

  // ── Render ────────────────────────────────────────────────
  return (
    <div className="relative min-h-screen" style={{ background: 'var(--cream)', color: 'var(--ink)' }}>

      {/* Shared header */}
      <NpHeader />
      {storageError && <p role="alert" className="error-box">Device storage unavailable. Changes may not be saved.</p>}

      {/* Main content area */}
      <div className="page-scroll" style={{ paddingTop: 0 }}>

        {/* ─── CALCULATE tab ─────────────────────────────── */}
        {activeTab === 'calculate' && calcStep === 'welcome' && (
          <WelcomeView onCartSelect={handleCartSelect} savedPlan={savedPlan} onRestore={restorePlan} />
        )}
        {activeTab === 'calculate' && calcStep === 'input' && (
          <MealInputView
            capacity={settings.mealsPerCart}
            numCarts={numCarts}
            options={options}
            setOptions={next => { setCalcError(null); setOptions(next); }}
            cartSpecials={cartSpecials}
            setCartSpecials={next => { setCalcError(null); setCartSpecials(next); }}
            cartNames={cartNames}
            setCartNames={setCartNames}
            onBack={() => setCalcStep('welcome')}
            onCalculate={handleCalculate}
            calcError={calcError}
          />
        )}
        {activeTab === 'calculate' && calcStep === 'results' && (
          <ResultsView
            carts={carts}
            excess={excess}
            cartNames={cartNames}
            onNameChange={(id, val) => setCartNames(prev => ({ ...prev, [id]: val }))}
            cartRows={cartRows}
            onRowChange={(id, val) => setCartRows(prev => {
              const next = { ...prev, [id]: val };
              const isOdd = id % 2 !== 0;
              const partner = isOdd ? id + 1 : id - 1;
              if (isOdd && (prev[partner] === undefined || prev[partner] === prev[id] || prev[partner] === '')) {
                next[partner] = val;
              }
              return next;
            })}
            onBack={() => setCalcStep('input')}
            onCrew={crewEnabled ? () => setActiveTab('crew') : undefined}
            onReset={handleReset}
          />
        )}

        {crewEnabled && <CrewRoom onUnread={setUnread} visible={activeTab === 'crew'} calculate={() => setActiveTab('calculate')}
          plan={calcStep === 'results' ? {
            options, numCarts, cartSpecials, cartRows, cartNames,
            capacity: settings.mealsPerCart, strategy: settings.distStrategy,
          } : null} />}

        {/* ─── LEARN tab ─────────────────────────────────── */}
        {activeTab === 'learn' && (
          <LearnView mealsPerCart={settings.mealsPerCart} />
        )}

        {/* ─── SETTINGS tab ──────────────────────────────── */}
        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            updateSetting={updateSetting}
          />
        )}

      </div>

      {/* Bottom navigation */}
      <BottomNav unread={unread} activeTab={activeTab} onTabChange={setActiveTab} />
    </div>
  );
};
