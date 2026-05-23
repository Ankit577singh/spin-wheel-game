# Real-Time Multiplayer Spin Wheel Game System

A high-concurrency, real-time multiplayer spin-wheel elimination game engine. Built with **Node.js**, **Express**, **Socket.IO**, and **PostgreSQL** using **Prisma ORM**. 

Players join stateful game lobbies using virtual coins. Once the lobby timer completes (or an administrator manually starts the game), a stateful game loop triggers, eliminating one player every few seconds in a real-time simulation until the final survivor takes the winner's pool.

---

## 🛠️ Technology Stack
* **Runtime**: Node.js (CommonJS)
* **Web Framework**: Express (v5)
* **Real-Time Communication**: Socket.IO (v4)
* **Database & ORM**: PostgreSQL & Prisma ORM (v7)
* **Security & Auth**: JWT (JSON Web Tokens), Bcrypt
* **Input Validation**: Zod Schema Engine

---

## 🚀 Features
* **Pessimistic Row-Locking Transactions**: Wallet debits, coin splits, and winner payouts are secured using raw PostgreSQL `SELECT ... FOR UPDATE` locks within atomic transactions to prevent double-spending.
* **Stateful Real-Time Timers**: Countdown timers and elimination loops are managed in-memory using highly efficient JS closure maps, keeping DB operations separate from high-frequency clock ticks.
* **Robust Authentication Handshake**: Secure JWT validation guards the REST API routes and authenticates Socket.IO connections directly at the WS handshake layer.
* **Centralized Interceptor Error Architecture**: Catch-all asynchronous wrappers pass runtime errors into a custom formatting pipeline, shielding database diagnostics from the client.
* **Zod Input Enforcement**: Strict validators verify incoming JSON payloads at runtime before letting requests reach controller logic.

---

## 📋 Prerequisites
Ensure you have the following installed on your local environment:
* **Node.js** (v18.x or higher)
* **npm** (v9.x or higher)
* **PostgreSQL** (v14 or higher)

---

## ⚙️ Setup & Installation

### 1. Clone & Install Dependencies
First, navigate to your local repository directory and run:
```bash
npm install
```

### 2. Configure Environment Variables
Create a `.env` file in the root of the project directory and configure the following variables:
```env
PORT=5000
NODE_ENV=development

# Database Connection URL (change details according to your PostgreSQL credentials)
DATABASE_URL="postgresql://postgres:password@localhost:5432/spin_game"

# JWT Secret Configuration
JWT_SECRET="your-super-secure-long-jwt-signing-secret"
JWT_EXPIRES_IN="7d"

# Game configuration settings (seconds)
LOBBY_TIMER_SECONDS=180
ELIMINATION_INTERVAL_SECONDS=7
```

### 3. Initialize the Database
Execute migrations to provision the database schemas and construct all tables:
```bash
npx prisma migrate dev --name init
```

### 4. Seed Seed Initial Settings & Accounts
Seed default split percentages and initial user/admin test profiles:
```bash
npx prisma db seed
```
*(Seeding initializes: `WINNER_SPLIT_PERCENT` = 70%, `ADMIN_SPLIT_PERCENT` = 20%, `APP_SPLIT_PERCENT` = 10%, an **admin** profile, and **3 player** profiles with free starter balances.)*

---

## 🏃 Running the Application

### Start Development Server
The server runs locally with automatic hot-reloads via `nodemon`:
```bash
npm run dev
```

The application will start, and the API will listen on:
* **REST Services**: [http://localhost:5000/api/v1](http://localhost:5000/api/v1)
* **Socket.IO Endpoint**: `ws://localhost:5000`

---

## 🛰️ Socket.IO Event Reference

### Client-to-Server Events
* `join_wheel` (payload: `wheelId`): Subscribes client socket to a specific game lobby room to listen for timer ticks and gameplay frames.
* `leave_wheel` (payload: `wheelId`): Unsubscribes client from a game room.

### Server-to-Client Broadcast Events
* `lobby_timer_started`: Emitted when an admin creates a wheel and triggers the entry period. Broadcasts `entryFee` and `secondsRemaining`.
* `lobby_countdown_tick`: Emitted every 1000ms by the state loop to synchronize the client's visual countdown clocks.
* `player_joined`: Broadcasts when a player registers for a lobby. Updates player lists and active jackpots.
* `game_started`: Broadcasts when the countdown hits zero with $\ge$ 3 players, signaling the start of the game.
* `player_eliminated`: Emitted every elimination tick (default: 7 seconds). Communicates the eliminated player, elimination order, and remaining survivors.
* `game_completed`: Broadcasts the winner's account details and their updated balance.
* `game_aborted`: Triggered if the countdown ends with < 3 players. Notifies users that their coins have been returned.
* `player_online`: Broadcasts when a client is connected and joins a wheel room.

---

## 📡 REST API Reference

| Method | Endpoint | Auth Guard | Role Restricted | Description |
| :--- | :--- | :---: | :---: | :--- |
| **POST** | `/api/v1/auth/signup` | No | None | Registers a new profile with 1000 starter coins |
| **POST** | `/api/v1/auth/login` | No | None | Authenticates user and returns a signed JWT token |
| **POST** | `/api/v1/wheels` | **Yes** | **ADMIN** Only | Creates a new game lobby with entryFee |
| **GET** | `/api/v1/wheels/active` | **Yes** | None | Retrieves current active game state and participant list |
| **POST** | `/api/v1/wheels/:id/start` | **Yes** | **ADMIN** Only | Forces countdown to end and starts the elimination game |
| **POST** | `/api/v1/wheels/join` | **Yes** | None | Deducts entry fee and registers player to the active lobby |
| **GET** | `/api/v1/system/health` | No | None | Validates database connectivity and system status |

---

## 🧠 System Assumptions & Chosen Approaches

During implementation, the following key architectural assumptions and chosen approaches were formulated to ensure stability, safety, and correctness:

### 1. Key Assumptions
* **Single Active Wheel Constraint**: We assume a single-game universe where only **one** wheel can be active (`CREATED`, `ACTIVE`, or `RUNNING`) at a time. This prevents resource dilution and server-wide race conditions under high traffic.
* **Lobby Minimum Threshold**: Lobbies are assumed to require at least **3 players** to start a valid game. A 2-player lobby is simple coin-tossing; 3+ players introduces real real-time elimination rounds. If the lobby countdown expires with less than 3 players, the game aborts and refunds are processed.
* **Administrator-Level Commissions**: The 20% system split goes entirely to the platform administrator. We assume the system contains at least one seed profile configured with the `ADMIN` role to collect this payout.
* **Free Play Starter Balance**: Users are assumed to start with **1000.00 virtual coins** upon signup. This facilitates immediate lobby testing and play operations without forcing complex payment system integration.

### 2. Missing Specifications & Chosen Approaches
* **Real-Time Client Authentication**: *Websocket security specifications were not detailed.* To secure active connection pipes, we chose the **Handshake Authentication Approach** using a custom Socket.IO connection middleware. The client passes their session Bearer JWT in the handshake headers, which is verified against the database before initiating WebSocket connections.
* **High-Throughput Concurrency Strategy**: *Concurrency constraints were not specified for multi-client entry fees.* To eliminate the risk of double-spending or over-joining a full lobby, we chose a **Pessimistic Row-Locking Approach** using raw SQL queries (`SELECT FOR UPDATE`) within isolated database transaction blocks (`prisma.$transaction`).
* **Game Server Scaling Strategy**: *Distributed state configurations were not specified.* Timer clocks (`setInterval` intervals) are currently maintained inside CPU memory closures (`Map` collections in `wheel.manager.js`). This single-node context is highly efficient but would clear active intervals upon server restarts. To solve this, game states are strictly mirrored in the persistent PostgreSQL DB, allowing a self-healing restart mechanism to easily restore in-flight games.

---

## 📂 Codebase Tour
```text
src/
├── config/             # DB instances & verified Zod environment schemas
├── controllers/        # Express handlers (parses inputs, returns responses)
├── jobs/               # Real-time state controllers (timers and game intervals)
├── middlewares/        # JWT authenticators, Zod validations, global error traps
├── routes/             # App routing directories split by services
├── services/           # Business logic layers (isolated transactional routines)
├── sockets/            # Socket.IO connection configurations and broadcasts
├── utils/              # Structured errors, asyncHandler, and API responses
├── validators/         # Zod schemas verifying requests
├── app.js              # Express app definition and global middlewares
└── server.js           # Server runner and clean processes shutdowns controller
```
