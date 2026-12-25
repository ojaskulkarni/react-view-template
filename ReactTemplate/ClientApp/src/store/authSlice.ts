// ----------------------------------------------------- auth slice
// The signed-in user, as Redux state: the claims token and the
// claims read out of it (auth/claims.ts). Everything role-driven
// in the UI selects from here.
//
// PERSISTENCE CHOICE (deliberate): auth is NOT persisted — not in
// the rvt-layout envelope (that stays layout-only, per the engine
// contract) and not under a key of its own. A reload returns to
// the signed-out read-only default, and the demo sign-in is one
// click in the launcher. Rationale: the demo token is unsigned
// POC material (see claims.ts); persisting it would let a stale
// role outlive the demo session it was minted in. When the MVC
// portal hosts the template, the host owns the real token and
// hands it in per session — this slice then just receives it.

import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import { parseClaims, type Claims } from "../auth/claims";

export interface AuthState {
  /** The raw claims token, or null when signed out. */
  token: string | null;
  /** The claims read from the token; null when signed out (or
   * when the token does not parse — treated as signed out). */
  claims: Claims | null;
}

const initialState: AuthState = { token: null, claims: null };

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    /** Sign in with a claims token (demo-issued locally in the
     * POC; host-issued when embedded). An unparseable token signs
     * nobody in. */
    signedIn(state, action: PayloadAction<string>) {
      const claims = parseClaims(action.payload);
      state.token = claims ? action.payload : null;
      state.claims = claims;
    },
    signedOut(state) {
      state.token = null;
      state.claims = null;
    },
  },
});

export const { signedIn, signedOut } = authSlice.actions;
export default authSlice.reducer;

// ------------------------------------------------------- selectors

interface AuthRootState {
  auth: AuthState;
}

export const selectClaims = (state: AuthRootState): Claims | null => state.auth.claims;
export const selectToken = (state: AuthRootState): string | null => state.auth.token;
