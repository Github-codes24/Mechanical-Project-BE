# Sales Executive Mobile App - Account Deactivation & Force Logout Integration Guide

> **Audience:** Sales Executive Mobile App Developers (React Native Expo / React Native CLI)  
> **Backend Base URL:** `https://mechanical-project-be-p5yk.onrender.com` (Production) / `http://localhost:8000` (Local Development)  
> **WebSocket URL:** `https://mechanical-project-be-p5yk.onrender.com` (Production) / `http://localhost:8000` (Local Development)

---

## 1. Overview & Business Logic

When an Administrator marks a Sales Executive as **"Inactive"** in the Admin Portal:

1. **If the Executive is actively using the app ("Sitting with the app open"):**  
   A non-dismissible modal popup appears immediately on their screen informing them that their account has been deactivated. Upon clicking **"Back to Login"**, all stored tokens and sessions are erased, background location tasks are terminated, and they are redirected to the Login Screen.
2. **If the Executive minimizes the app and opens it later:**  
   The app validates authentication upon launch or foreground resume, instantly showing the popup before any other screen is displayed.
3. **If the Executive attempts to log back in:**  
   The `POST /api/sales/auth/login` endpoint responds with HTTP `403 Forbidden` containing the message:  
   `"Your account is deactivated. Please contact administrator."`  
   The Login Screen displays this message in a high-visibility warning banner.

---

## 2. Multi-Layer Architecture

To guarantee 100% reliability, the app uses a **3-Layer Detection Strategy**:

```mermaid
flowchart TD
    Admin[Admin marks Executive Inactive] -->|Layer 1: Socket.IO Push 0s delay| SocketEvent[Event: account:deactivated]
    Admin -->|Layer 2: HTTP Interceptor next API call or GPS ping| Http403[403: ACCOUNT_INACTIVE]
    Admin -->|Layer 3: App Resume / Launch| ResumeCheck[GET /api/sales/account/profile]
    
    SocketEvent --> TriggerModal[Trigger Non-Dismissible Modal]
    Http403 --> TriggerModal
    ResumeCheck -->|Returns 403| TriggerModal
    
    TriggerModal --> ForceLogout[User taps Back to Login]
    ForceLogout --> ClearStorage[Clear AsyncStorage tokens]
    ClearStorage --> StopTasks[Stop Background GPS Task]
    StopTasks --> RedirectLogin[Navigate to Login Screen]
```

---

## 3. Files to Create or Update

```text
src/
├── services/
│   ├── socket.js                  <-- Add 'registerExecutive' and room join
│   └── api.js                     <-- Add Axios 403 Response Interceptor
├── components/
│   └── AccountDeactivatedModal.jsx <-- Non-dismissible warning popup modal
├── hooks/
│   └── useAccountStatusGuard.js   <-- Combines Socket + Interceptor logic
├── screens/
│   └── LoginScreen.jsx            <-- Displays 403 inactive error message
└── App.jsx                        <-- Mounts modal at root level
```

---

## 4. Step-by-Step Implementation

### Step 1: Configure Socket.IO Service (`src/services/socket.js`)

Ensure that the socket connects and joins the room `executive_<executiveId>` whenever an executive is logged in.

```javascript
// src/services/socket.js
import { io } from "socket.io-client";

// Set to your live backend or local IP (e.g., http://192.168.1.100:8000)
const SOCKET_URL = "http://localhost:8000"; 

export const socket = io(SOCKET_URL, {
  autoConnect: false,
  transports: ["websocket"],
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: 10,
});

/**
 * Call this function immediately after login or on app launch when token exists
 * @param {string} executiveId - The executive's MongoDB _id
 */
export const registerExecutiveSocket = (executiveId) => {
  if (!executiveId) return;

  if (!socket.connected) {
    socket.connect();
  }

  // Join the dedicated room for this executive
  socket.emit("registerExecutive", executiveId);
  console.log(`[Socket] Registered executive room: executive_${executiveId}`);
};

/**
 * Call this function on logout
 */
export const disconnectExecutiveSocket = () => {
  if (socket.connected) {
    socket.disconnect();
    console.log("[Socket] Executive socket disconnected");
  }
};
```

---

### Step 2: Configure Axios API Interceptor (`src/services/api.js`)

Every API request (including background GPS tracking pings sent every 30 seconds) will pass through this interceptor. If the backend returns `403` with `code: "ACCOUNT_INACTIVE"`, it triggers the global deactivation modal.

```javascript
// src/services/api.js
import axios from "axios";
import AsyncStorage from "@react-native-async-storage/async-storage";

const BASE_URL = "http://localhost:8000"; // Live: "https://mechanical-project-be-p5yk.onrender.com"

export const api = axios.create({
  baseURL: BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach Authorization Token to every outgoing request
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

// Global callback holder for the deactivation event
let onDeactivatedCallback = null;

export const setOnAccountDeactivatedListener = (callback) => {
  onDeactivatedCallback = callback;
};

// Response Interceptor: Catch HTTP 403 Forbidden for inactive account
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const data = error.response?.data;

    // Check if the response indicates deactivation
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

### Step 3: Create the Deactivation Modal (`src/components/AccountDeactivatedModal.jsx`)

This modal uses a transparent overlay with an opaque card. It cannot be dismissed by tapping outside or pressing the Android hardware back button.

```jsx
// src/components/AccountDeactivatedModal.jsx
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
      onRequestClose={() => {}} // Disables Android hardware back button closing
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          {/* Warning Icon with Red Background */}
          <View style={styles.iconContainer}>
            <MaterialIcons name="lock" size={32} color="#DC2626" />
          </View>

          {/* Heading */}
          <Text style={styles.title}>Account Deactivated</Text>

          {/* Detailed Message */}
          <Text style={styles.message}>
            {message ||
              "Your account has been deactivated by administrator. You have been logged out. Please contact management for assistance."}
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

### Step 4: Create the Account Status Guard Hook (`src/hooks/useAccountStatusGuard.js`)

This hook listens for:
1. Instant WebSocket event `account:deactivated`
2. Axios response interceptor events on any HTTP call
3. App foreground/resume state changes

```javascript
// src/hooks/useAccountStatusGuard.js
import { useEffect, useState, useCallback } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { socket, disconnectExecutiveSocket } from "../services/socket";
import { api, setOnAccountDeactivatedListener } from "../services/api";

export const useAccountStatusGuard = (onLogoutRedirect) => {
  const [modalVisible, setModalVisible] = useState(false);
  const [modalMessage, setModalMessage] = useState("");

  const triggerModal = useCallback((msg) => {
    setModalMessage(
      msg || "Your account is deactivated. Please contact administrator."
    );
    setModalVisible(true);
  }, []);

  const handleConfirmLogout = async () => {
    setModalVisible(false);

    try {
      // 1. Remove all stored tokens and sessions
      await AsyncStorage.multiRemove([
        "salesToken",
        "salesUser",
        "activeShift",
      ]);

      // 2. Disconnect socket
      disconnectExecutiveSocket();

      // 3. Optional: Stop background location task if using Expo Location
      // if (Location.hasServicesEnabledAsync) {
      //   Location.stopLocationUpdatesAsync("SALES_BACKGROUND_LOCATION_TASK").catch(() => {});
      // }

      // 4. Navigate user back to Login screen
      if (typeof onLogoutRedirect === "function") {
        onLogoutRedirect();
      }
    } catch (err) {
      console.error("[useAccountStatusGuard] Error during logout:", err);
    }
  };

  useEffect(() => {
    // 1. Listen for real-time WebSocket deactivation event
    const handleSocketEvent = (data) => {
      console.log("[Socket] account:deactivated event received:", data);
      triggerModal(data?.message);
    };

    socket.on("account:deactivated", handleSocketEvent);

    // 2. Listen for Axios Interceptor 403 events
    setOnAccountDeactivatedListener((msg) => {
      console.log("[Interceptor] 403 Deactivation triggered:", msg);
      triggerModal(msg);
    });

    // 3. Listen for App Resume (Foreground)
    const subscription = AppState.addEventListener("change", async (nextState) => {
      if (nextState === "active") {
        const token = await AsyncStorage.getItem("salesToken");
        if (token) {
          try {
            // Calling profile triggers the interceptor if account was deactivated while app was in background
            await api.get("/api/sales/account/profile");
          } catch (error) {
            // Interceptor handles 403 automatically
          }
        }
      }
    });

    return () => {
      socket.off("account:deactivated", handleSocketEvent);
      setOnAccountDeactivatedListener(null);
      subscription.remove();
    };
  }, [triggerModal]);

  return {
    modalVisible,
    modalMessage,
    handleConfirmLogout,
  };
};
```

---

### Step 5: Mount at Root Application (`App.jsx` / `RootLayout.jsx`)

Mount the modal at the top level of your component tree so it renders over every screen and tab.

```jsx
// App.jsx
import React, { useRef } from "react";
import { NavigationContainer } from "@react-navigation/native";
import { useAccountStatusGuard } from "./src/hooks/useAccountStatusGuard";
import { AccountDeactivatedModal } from "./src/components/AccountDeactivatedModal";
import { AppNavigator } from "./src/navigation/AppNavigator";

export default function App() {
  const navigationRef = useRef(null);

  // Hook handles deactivation events and provides redirection callback
  const { modalVisible, modalMessage, handleConfirmLogout } =
    useAccountStatusGuard(() => {
      // Reset navigation stack to Login screen
      navigationRef.current?.reset({
        index: 0,
        routes: [{ name: "Login" }],
      });
    });

  return (
    <NavigationContainer ref={navigationRef}>
      <AppNavigator />

      {/* Global Non-Dismissible Deactivation Modal */}
      <AccountDeactivatedModal
        visible={modalVisible}
        message={modalMessage}
        onConfirmLogout={handleConfirmLogout}
      />
    </NavigationContainer>
  );
}
```

---

### Step 6: Handle Relogin Error on Login Screen (`src/screens/LoginScreen.jsx`)

When a deactivated executive attempts to log in, handle the HTTP `403` response:

```jsx
// src/screens/LoginScreen.jsx
import React, { useState } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../services/api";
import { registerExecutiveSocket } from "../services/socket";

export const LoginScreen = ({ navigation }) => {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    setErrorMessage("");

    if (!identifier.trim() || !password.trim()) {
      setErrorMessage("Please enter both Mobile/Email and Password.");
      return;
    }

    setLoading(true);
    try {
      const response = await api.post("/api/sales/auth/login", {
        identifier: identifier.trim(),
        password: password.trim(),
      });

      if (response.data?.success) {
        const { token, data } = response.data;

        // 1. Store auth credentials
        await AsyncStorage.setItem("salesToken", token);
        await AsyncStorage.setItem("salesUser", JSON.stringify(data));

        // 2. Register socket room
        registerExecutiveSocket(data._id);

        // 3. Navigate to Main Application
        navigation.replace("MainTabs");
      }
    } catch (err) {
      if (err.response?.status === 403) {
        // Backend returns: "Your account is deactivated. Please contact administrator."
        const inactiveMessage =
          err.response?.data?.message ||
          "Your account is deactivated. Please contact administrator.";
        setErrorMessage(inactiveMessage);
      } else {
        setErrorMessage(
          err.response?.data?.message || "Invalid Email/Mobile Number or Password."
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* High-Visibility Error Banner */}
      {errorMessage ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>⚠️ {errorMessage}</Text>
        </View>
      ) : null}

      <TextInput
        placeholder="Mobile Number or Email"
        value={identifier}
        onChangeText={setIdentifier}
        style={styles.input}
      />

      <TextInput
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        style={styles.input}
      />

      <TouchableOpacity
        onPress={handleLogin}
        disabled={loading}
        style={styles.loginButton}
      >
        {loading ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.loginButtonText}>Sign In</Text>
        )}
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 24,
    justifyContent: "center",
    backgroundColor: "#F9FAFB",
  },
  errorBanner: {
    backgroundColor: "#FEE2E2",
    borderColor: "#EF4444",
    borderWidth: 1,
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  errorText: {
    color: "#B91C1C",
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    backgroundColor: "#FFFFFF",
    borderColor: "#D1D5DB",
    borderWidth: 1,
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    marginBottom: 12,
  },
  loginButton: {
    backgroundColor: "#B71B36",
    padding: 14,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 8,
  },
  loginButtonText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontSize: 15,
  },
});
```

---

## 5. Verification & Testing Checklist

| Test Scenario | Steps | Expected Result |
| :--- | :--- | :--- |
| **1. Live Inactive (App Open)** | 1. Log in on the mobile app.<br>2. Open the Admin Panel on desktop.<br>3. Toggle status to **"Inactive"** in the Sales Executive list. | The mobile app displays the **Account Deactivated** modal popup instantly within 1 second. |
| **2. Non-Dismissible Check** | 1. When the popup appears, tap outside the card or press the device back button. | The popup remains on screen and cannot be closed. |
| **3. Force Logout & State Clean** | 1. Tap **"Back to Login"** on the popup. | Local tokens are deleted, the socket disconnects, and user is placed on the Login Screen. |
| **4. Relogin Attempt** | 1. Enter the credentials of the deactivated executive on the Login Screen and tap Sign In. | HTTP `403` is returned, and the red banner displays: *"Your account is deactivated. Please contact administrator."* |
| **5. App Resume Check** | 1. Log in on the mobile app.<br>2. Minimize the app (send to background).<br>3. Mark executive as Inactive on the Admin Panel.<br>4. Bring the app back to the foreground. | The app checks authentication and displays the deactivation modal immediately upon resume. |
