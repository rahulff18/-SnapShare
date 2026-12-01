import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  real,
  jsonb,
  index,
  vector,
} from "drizzle-orm/pg-core";

// 1. Admin Users
export const admins = pgTable("admins", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 2. Google Drive Connections (stores OAuth tokens for admin Drive access)
export const driveConnections = pgTable("drive_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  adminId: uuid("admin_id")
    .references(() => admins.id, { onDelete: "cascade" })
    .notNull(),
  googleAccountEmail: text("google_account_email").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at"),
  scope: text("scope"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// 3. Events
export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    adminId: uuid("admin_id")
      .references(() => admins.id, { onDelete: "cascade" })
      .notNull(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    eventDate: timestamp("event_date"),
    description: text("description"),
    coverImageUrl: text("cover_image_url"),
    isPublic: boolean("is_public").default(true).notNull(),
    requireApproval: boolean("require_approval").default(true).notNull(),
    accessCode: text("access_code"),
    isArchived: boolean("is_archived").default(false).notNull(),
    similarityThreshold: real("similarity_threshold").default(0.45).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("events_slug_idx").on(table.slug)]
);

// 4. Event Folders (Google Drive folders linked to an event)
export const eventFolders = pgTable("event_folders", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  driveConnectionId: uuid("drive_connection_id")
    .references(() => driveConnections.id, { onDelete: "cascade" })
    .notNull(),
  driveFolderId: text("drive_folder_id").notNull(),
  folderName: text("folder_name"),
  folderUrl: text("folder_url"),
  lastSyncedAt: timestamp("last_synced_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 5. Photographs & Indexing Status
export const photos = pgTable(
  "photos",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .references(() => events.id, { onDelete: "cascade" })
      .notNull(),
    eventFolderId: uuid("event_folder_id").references(() => eventFolders.id, {
      onDelete: "set null",
    }),
    driveFileId: text("drive_file_id").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    fileSize: integer("file_size"),
    driveModifiedTime: timestamp("drive_modified_time"),
    width: integer("width"),
    height: integer("height"),
    // Indexing status: 'pending' | 'processing' | 'indexed' | 'failed'
    indexingStatus: text("indexing_status").default("pending").notNull(),
    indexingError: text("indexing_error"),
    faceCount: integer("face_count").default(0).notNull(),
    isDeleted: boolean("is_deleted").default(false).notNull(),
    indexedAt: timestamp("indexed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("photos_event_status_idx").on(table.eventId, table.indexingStatus),
    index("photos_drive_file_idx").on(table.eventId, table.driveFileId),
  ]
);

// 6. Detected Faces & 512-dim Embeddings (pgvector)
export const faceEmbeddings = pgTable(
  "face_embeddings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .references(() => events.id, { onDelete: "cascade" })
      .notNull(),
    photoId: uuid("photo_id")
      .references(() => photos.id, { onDelete: "cascade" })
      .notNull(),
    embedding: vector("embedding", { dimensions: 512 }).notNull(),
    boundingBox: jsonb("bounding_box").$type<{
      x: number;
      y: number;
      width: number;
      height: number;
    }>(),
    detectionScore: real("detection_score"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("face_embeddings_event_idx").on(table.eventId),
    index("face_embeddings_photo_idx").on(table.photoId),
    index("face_embeddings_hnsw_idx").using(
      "hnsw",
      table.embedding.op("vector_cosine_ops")
    ),
  ]
);

// 7. Guest Consent Records
export const guestConsentRecords = pgTable("guest_consent_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  sessionToken: text("session_token").notNull(),
  consentedAt: timestamp("consented_at").defaultNow().notNull(),
});

// 8. Guest Search Sessions (for analytics & reporting incorrect matches)
export const guestSearchSessions = pgTable("guest_search_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  matchCount: integer("match_count").default(0).notNull(),
  reportedIncorrect: boolean("reported_incorrect").default(false).notNull(),
  reportNotes: text("report_notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// 9. Guest Access Requests (Admin approves guest + chooses access level)
export const guestAccessRequests = pgTable(
  "guest_access_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .references(() => events.id, { onDelete: "cascade" })
      .notNull(),
    guestName: text("guest_name").notNull(),
    guestContact: text("guest_contact"),
    // Unique guest token stored in browser / URL
    guestToken: text("guest_token").notNull().unique(),
    // 'pending' | 'approved' | 'rejected'
    status: text("status").default("pending").notNull(),
    // 'full_and_selfie' (Option 1: Complete Photos + My Photos) | 'selfie_only' (Option 2: Only My Photos)
    accessLevel: text("access_level").default("selfie_only").notNull(),
    approvedAt: timestamp("approved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("guest_access_event_idx").on(table.eventId, table.status),
    index("guest_access_token_idx").on(table.guestToken),
  ]
);

// 10. Sync History
export const syncHistory = pgTable("sync_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  eventId: uuid("event_id")
    .references(() => events.id, { onDelete: "cascade" })
    .notNull(),
  addedCount: integer("added_count").default(0).notNull(),
  updatedCount: integer("updated_count").default(0).notNull(),
  deletedCount: integer("deleted_count").default(0).notNull(),
  status: text("status").default("completed").notNull(),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
