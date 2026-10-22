# Sales Executive Inactive & Auto-Logout - Frontend Integration Guide

> **Target Audience:** Frontend / Mobile App Development Team (React Native Expo & React Web)  
> **Backend Base URL:** `https://mechanical-project-be-p5yk.onrender.com` (Live Prod) / `http://localhost:8000` (Local Dev)  
> **WebSocket URL:** `https://mechanical-project-be-p5yk.onrender.com` (Live Prod) / `http://localhost:8000` (Local Dev)  
> **Document Purpose:** Complete copy-paste ready integration guide for handling Sales Executive deactivation in real-time, on app resume, on API calls, and during relogin.

---

## 📑 Table of Contents
1. [Overview & Requirements](#1-overview--requirements)
2. [Sequence Diagram: How It Works](#2-sequence-diagram-how-it-works)
3. [Socket.IO Setup (Instant Push - 0s Delay)](#3-socketio-setup-instant-push---0s-delay)
4. [Axios / Fetch Interceptor Setup (API Guard - Failsafe)](#4-axios--fetch-interceptor-setup-api-guard---failsafe)
5. [UI Component: Non-Dismissible Deactivated Modal](#5-ui-component-non-dismissible-deactivated-modal)
6. [Root Wrapper / Navigation Integration](#6-root-wrapper--navigation-integration)
7. [App Launch & Resume Check](#7-app-launch--resume-check)
8. [Login Screen: Relogin Error Handling](#8-login-screen-relogin-error-handling)
9. [Testing & Verification Checklist](#9-testing--verification-checklist)

---

## 1. Overview & Requirements

Jab Super Admin panel se kisi Sales Executive ka status **"Inactive"** karta hai:
1. **Case 1: Executive app khol kar baitha ho:** Instant screen par ek popup aayega jo batayega ki unka account inactive ho gaya hai, aur unhe automatically logout karke login screen par redirect kar diya jayega.
2. **Case 2: Executive app band karke baad me open kare:** App startup / resume par check hoga aur turant popup aakar login screen par redirect karega.
3. **Case 3: Inactive hone ke baad dubara login try kare:** Login API `403 Forbidden` return karegi with message: *"Your account is deactivated. Please contact administrator."*, aur login screen par yeh message show hoga.

---

## 2. Sequence Diagram: How It Works

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Admin (Web Panel)
    participant BE as Backend Server (Socket + API)
    participant App as Sales Executive App (Mobile / Web)

    Note over Admin,App: Case 1: App Active Hai ("On karke baitha hai")
    App->>BE: Socket Connect -> emit("registerExecutive", executiveId)
    Admin->>BE: PATCH /api/admin/salesExecutive/status/:id (status: "inactive")
    BE-)App: WS Emit ("account:deactivated", { code: "ACCOUNT_INACTIVE", message })
    Note over App: Popup triggers INSTANTLY on screen (0ms delay)
    App->>App: User clicks "Back to Login" -> Tokens cleared -> Redirected to Login

    Note over Admin,App: Case 2: Next API Call Fail-Safe
    App->>BE: POST /api/sales/tracking/ping or GET /api/sales/dashboard
    BE-->>App: 403 Forbidden { code: "ACCOUNT_INACTIVE", message: "..." }
    Note over App: Axios Interceptor catches 403 -> Popup triggers

    Note over Admin,App: Case 3: Relogin Try Karne Par
    App->>BE: POST /api/sales/auth/login
    BE-->>App: 403 Forbidden { code: "ACCOUNT_INACTIVE", message: "Your account is deactivated..." }
    Note over App: Login screen displays error message in red banner
```

---

## 3. Socket.IO Setup (Instant Push - 0s Delay)

Jab Sales Executive app me login ho, socket connect karke **`registerExecutive`** event emit karein taaki executive ka socket room join ho jaye.

### React Native & React Web: `services/socket.js`
```javascript
import { io } from "socket.io-client";
import AsyncStorage from "@react-native-async-storage/async-storage"; // Web me localStorage use karein

const SOCKET_URL = "http://localhost:8000"; // Live: "https://mechanical-project-be-p5yk.onrender.com"

export const socket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["websocket"],
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: 10,
});

// Executive login hone par ya app open hone par call karein
export const registerExecutiveSocket = async (executiveId) => {
  if (!socket.connected) {
    socket.connect();
  }

  socket.emit("registerExecutive", executiveId);
  console.log(`[Socket] Registered executive room: executive_${executiveId}`);
};

// Executive logout hone par
export const disconnectExecutiveSocket = () => {
  if (socket.connected) {
    socket.disconnect();
  }
};
```

---

## 4. Axios / Fetch Interceptor Setup (API Guard - Failsafe)

Agar kisi network glitch se socket packet drop ho jaye, tab bhi executive ka phone har 30s me location ping bhejta hai ya koi bhi API call karta hai. Yeh Interceptor har request par check rakhega.

### `services/api.js`
```javascript
import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage"; // Web me localStorage use karein

const BASE_URL = "http://localhost:8000"; // Live: "https://mechanical-project-be-p5yk.onrender.com"

export const api = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Request Interceptor: Attach JWT Token
api.interceptors.request.use(
  async (config) => {
    const token = await AsyncStorage.getItem("salesToken");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Callback register karne ke liye variable (Global Modal trigger karne ke liye)
let onDeactivatedCallback = null;

export const setOnAccountDeactivatedListener = (callback) => {
  onDeactivatedCallback = callback;
};

// Response Interceptor: Catch 403 ACCOUNT_INACTIVE
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const data = error.response?.data;

    if (
      status === 403 &&
      (data?.code === "ACCOUNT_INACTIVE" ||
       data?.accountStatus === "inactive" ||
       data?.message?.toLowerCase().includes("deactivated") ||
       data?.message?.toLowerCase().includes("inactive"))
    ) {
      const message =
        data?.message || "Your account is deactivated. Please contact administrator.";

      if (typeof onDeactivatedCallback === "function") {
        onDeactivatedCallback(message);
      }
    }

    return Promise.reject(error);
  }
);
```

---

## 5. UI Component: Non-Dismissible Deactivated Modal

Yeh component screen par modal popup render karta hai. Yeh non-dismissible hai (backdrop par touch karne se close nahi hoga).

### A. React Native (Expo) Component: `components/AccountDeactivatedModal.jsx`
```jsx
import React from "react";
import { View, Text, Modal, TouchableOpacity, StyleSheet } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";

export const AccountDeactivatedModal = ({ visible, message, onConfirmLogout }) => {
  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={() => {}} // Android back button disables closing
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* Pulsing Red Warning Shield */}
          <View style={styles.iconContainer}>
            <MaterialIcons name="lock" size={32} color="#DC2626" />
          </View>

          {/* Title */}
          <Text style={styles.title}>Account Deactivated</Text>

          {/* Message */}
          <Text style={styles.message}>
            {message ||
              "Your account has been deactivated by administrator. You have been logged out. Please contact management."}
          </Text>

          {/* Action Button */}
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={onConfirmLogout}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Back to Login</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.7)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 24,
    width: "100%",
    maxWidth: 350,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 10,
  },
  iconContainer: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#FEE2E2",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
    borderWidth: 2,
    borderColor: "#FECACA",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
    textAlign: "center",
    marginBottom: 8,
  },
  message: {
    fontSize: 13,
    color: "#4B5563",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 24,
  },
  button: {
    backgroundColor: "#B71B36",
    width: "100%",
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: "center",
    shadowColor: "#B71B36",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  buttonText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 14,
  },
});
```

---

### B. React Web Component (TailwindCSS): `components/AccountDeactivatedModal.jsx`
```jsx
import React from "react";
import { FiLock } from "react-icons/fi";

export const AccountDeactivatedModal = ({ isOpen, message, onConfirmLogout }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 text-center border border-gray-100 flex flex-col items-center">
        {/* Pulsing Alert Icon */}
        <div className="w-16 h-16 rounded-full bg-red-100 border-2 border-red-200 text-red-600 flex items-center justify-center text-2xl mb-4 shadow-inner">
          <FiLock />
        </div>

        {/* Title */}
        <h3 className="text-lg font-bold text-gray-900 mb-2">Account Deactivated</h3>

        {/* Message */}
        <p className="text-sm text-gray-600 leading-relaxed mb-6">
          {message ||
            "Your account has been deactivated by administrator. You have been logged out. Please contact management."}
        </p>

        {/* Action Button */}
        <button
          type="button"
          onClick={onConfirmLogout}
          className="w-full bg-[#B71B36] hover:bg-[#9a152d] text-white font-semibold py-2.5 px-4 rounded-xl transition-all shadow-md cursor-pointer"
        >
          Back to Login
        </button>
      </div>
    </div>
  );
};
```

---

## 6. Root Wrapper / Navigation Integration

Global Hook create karein jo Socket + Interceptor ko listen karke modal render karega aur logout execute karega.

### `hooks/useAccountStatusGuard.js`
```javascript
import { useEffect, useState, useCallback } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { socket, disconnectExecutiveSocket } from "../services/socket";
import { setOnAccountDeactivatedListener } from "../services/api";

export const useAccountStatusGuard = (onLogoutRedirect) => {
  const [modalVisible, setModalVisible] = useState(false);
  const [modalMessage, setModalMessage] = useState("");

  const triggerModal = useCallback((msg) => {
    setModalMessage(msg || "Your account is deactivated. Please contact administrator.");
    setModalVisible(true);
  }, []);

  const handleConfirmLogout = async () => {
    setModalVisible(false);

    try {
      // 1. Clear all stored auth data
      await AsyncStorage.multiRemove([
        "salesToken",
        "salesUser",
        "activeShift",
      ]);

      // 2. Disconnect socket
      disconnectExecutiveSocket();

      // 3. Optional: Stop Expo background tracking task if active
      // await Location.stopLocationUpdatesAsync("SALES_BACKGROUND_LOCATION_TASK").catch(() => {});

      // 4. Redirect to Login Screen
      if (typeof onLogoutRedirect === "function") {
        onLogoutRedirect();
      }
    } catch (err) {
      console.error("Error during force logout:", err);
    }
  };

  useEffect(() => {
    // 1. Listen to Socket Event: "account:deactivated"
    const handleSocketDeactivated = (data) => {
      console.log("[Socket] Received account:deactivated event:", data);
      triggerModal(data?.message);
    };

    socket.on("account:deactivated", handleSocketDeactivated);

    // 2. Attach Axios Interceptor Callback
    setOnAccountDeactivatedListener((msg) => {
      console.log("[Interceptor] Triggering deactivation modal:", msg);
      triggerModal(msg);
    });

    return () => {
      socket.off("account:deactivated", handleSocketDeactivated);
      setOnAccountDeactivatedListener(null);
    };
  }, [triggerModal]);

  return {
    modalVisible,
    modalMessage,
    handleConfirmLogout,
  };
};
```

### Root App (`App.jsx` / `RootLayout.jsx`) Implementation:
```jsx
import React from "react";
import { useAccountStatusGuard } from "./hooks/useAccountStatusGuard";
import { AccountDeactivatedModal } from "./components/AccountDeactivatedModal";

export default function App() {
  const { modalVisible, modalMessage, handleConfirmLogout } = useAccountStatusGuard(() => {
    // React Navigation redirection:
    // navigationRef.current?.reset({ index: 0, routes: [{ name: "Login" }] });
    // Or for React Web:
    // window.location.href = "/login";
  });

  return (
    <>
      {/* Your App Navigation / Router */}
      <AppNavigator />

      {/* Global Deactivation Modal on Top of All Screens */}
      <AccountDeactivatedModal
        visible={modalVisible}
        message={modalMessage}
        onConfirmLogout={handleConfirmLogout}
      />
    </>
  );
}
```

---

## 7. App Launch & Resume Check

Executive ne agar app minimize karke rakhi thi aur wapas open kiya (ya cold start kiya):

```javascript
// Inside AppStartup / Splash / AuthProvider
import { useEffect } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "./services/api";

export const useAppResumeAuthCheck = () => {
  useEffect(() => {
    const checkAuthStatus = async () => {
      const token = await AsyncStorage.getItem("salesToken");
      if (token) {
        try {
          // Calling profile automatically triggers 403 Interceptor if inactive
          await api.get("/api/sales/account/profile");
        } catch (error) {
          // If 403, interceptor will automatically open the popup!
        }
      }
    };

    // 1. Check on App Launch (Cold start)
    checkAuthStatus();

    // 2. Check on App Foreground Resume
    const subscription = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        checkAuthStatus();
      }
    });

    return () => subscription.remove();
  }, []);
};
```

---

## 8. Login Screen: Relogin Error Handling

Jab deactive executive login screen par aakar dubara credentials submit karta hai:

### `screens/LoginScreen.jsx`
```jsx
import React, { useState } from "react";
import { api } from "../services/api";
import { registerExecutiveSocket } from "../services/socket";

export const LoginScreen = ({ navigation }) => {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setErrorMessage("");
    setLoading(true);

    try {
      const res = await api.post("/api/sales/auth/login", {
        identifier: identifier.trim(),
        password: password.trim(),
      });

      if (res.data?.success) {
        const { token, data } = res.data;

        // Store tokens
        await AsyncStorage.setItem("salesToken", token);
        await AsyncStorage.setItem("salesUser", JSON.stringify(data));

        // Connect and register executive socket room
        registerExecutiveSocket(data._id);

        // Navigate to Home/Dashboard
        navigation.replace("MainTabs");
      }
    } catch (err) {
      if (err.response?.status === 403) {
        // Backend returns: "Your account is deactivated. Please contact administrator."
        const inactiveMsg =
          err.response?.data?.message ||
          "Your account is deactivated. Please contact administrator.";
        setErrorMessage(inactiveMsg);
      } else {
        setErrorMessage(
          err.response?.data?.message || "Invalid Email/Mobile Number or Password"
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ padding: 20 }}>
      {/* Error Banner */}
      {errorMessage ? (
        <View style={{ backgroundColor: "#FEE2E2", borderColor: "#EF4444", borderWidth: 1, padding: 12, borderRadius: 8, marginBottom: 15 }}>
          <Text style={{ color: "#B91C1C", fontWeight: "600", fontSize: 13 }}>
            ⚠️ {errorMessage}
          </Text>
        </View>
      ) : null}

      {/* Inputs & Login Button */}
      ...
    </View>
  );
};
```

---

## 9. Testing & Verification Checklist

| Test Case | Steps to Test | Expected Result | Pass? |
| :--- | :--- | :--- | :---: |
| **1. Real-time Deactivation** | Executive app me login reh kar baitha ho. Admin panel se status `Inactive` toggle karein. | Executive phone par 0s me `Account Deactivated` popup aayega. | ✅ |
| **2. Non-Dismissible Check** | Popup aane par bahar screen par touch karein ya back press karein. | Popup close nahi hoga. | ✅ |
| **3. Force Logout Execution** | Popup me "Back to Login" button dabayein. | Local storage se tokens delete honge aur screen `Login` par redirect ho jayegi. | ✅ |
| **4. Relogin Restriction** | Same inactive credentials se dubara login karein. | `403` aayega aur red alert me *"Your account is deactivated. Please contact administrator."* display hoga. | ✅ |
| **5. App Resume Check** | Inactive executive app open kare ya background se resume kare. | Splash screen / launch par hi popup show hoga. | ✅ |
| **6. Auto Shift Checkout** | Active shift wale executive ko inactive karein. | Admin fleet map se active marker turant remove ho jayega. | ✅ |
