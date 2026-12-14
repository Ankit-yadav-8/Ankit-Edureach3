import { createContext, useContext, useState, useCallback, Suspense } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import { lazyRetry } from "../utils/lazyRetry.js";

const EnrolModalDialog = lazyRetry(() => import("./EnrolModalDialog.jsx"));

const EnrolCtx = createContext(null);
export const useEnrol = () => useContext(EnrolCtx);

/**
 * Provides `useEnrol().open(planKey)` across the portal while keeping the
 * full enrollment modal UI and payment SDK lazy-loaded until opened.
 */
export function EnrolProvider({ children }) {
  const [plan, setPlan] = useState(null);
  const { isLoggedIn, openLogin } = useAuth() || {};

  // Purchasing requires an account (the enrolment is tied to the logged-in
  // user). Guests who tap "Enrol" are sent to log in first, then can retry.
  const open = useCallback((planKey) => {
    if (!isLoggedIn) { openLogin?.(); return; }
    setPlan(planKey);
  }, [isLoggedIn, openLogin]);

  const close = useCallback(() => setPlan(null), []);

  return (
    <EnrolCtx.Provider value={{ open }}>
      {children}
      {plan && (
        <Suspense fallback={null}>
          <EnrolModalDialog plan={plan} onClose={close} />
        </Suspense>
      )}
    </EnrolCtx.Provider>
  );
}
