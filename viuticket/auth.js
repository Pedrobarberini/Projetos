import { initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import logo from "./google-sign-in.svg";

async function hostingConfig() {
  const projectId = "viuticket-286d25af0e";
  const res = await fetch("/__/firebase/init.json", {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error("Configuração do Firebase indisponível.");
  const config = await res.json();
  if (
    config.projectId !== projectId ||
    config.authDomain !== projectId + ".firebaseapp.com" ||
    !config.apiKey
  )
    throw new Error("Projeto de autenticação inesperado.");
  return { ...config, appId: "1:220645726009:web:b0c2f92754f337f80b7ae8" };
}

export async function startAuth(change) {
  const local = import.meta.env.VITE_FIREBASE_AUTH === "emulator";
  const config = local
    ? {
        projectId: "demo-viuticket",
        apiKey: "demo-key",
        authDomain: "localhost",
      }
    : await hostingConfig();
  const auth = getAuth(initializeApp(config));
  if (local) connectAuthEmulator(auth, "http://127.0.0.1:9099");
  auth.languageCode = "pt-BR";
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await auth.authStateReady();
  onAuthStateChanged(auth, change);
  return {
    logo,
    current: () => auth.currentUser,
    login: () => signInWithPopup(auth, provider),
    logout: () => signOut(auth),
  };
}
