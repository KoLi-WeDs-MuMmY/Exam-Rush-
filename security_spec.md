# Security Specification — Class 10 Board 90+ Command Center

## 1. Data Invariants
1. **Owner-Only Isolation**: Every document under `/users/{userId}/...` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId` and `data.uid == request.auth.uid`.
2. **PII Segregation**: Student email, display name, and avatar URL reside exclusively in `/users/{userId}/private/profile` and are never readable by other users.
3. **Document ID Containment**: `private/{docId}` only permits `docId == 'profile'`, and `studyState/{docId}` only permits `docId == 'main'`. All path IDs (`userId`, `mistakeId`, `mockId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
4. **Immutable Ownership & Timestamps**: `uid` and `createdAt` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on every write.
5. **Bounded Sizes & Lists**: Every string has strict `.size()` bounds matching `firebase-blueprint.json`; `lostMarks` is bounded to `<= 30` items; `chapterProgress` and delta maps are bounded in key count (`<= 450` keys) to prevent denial-of-wallet abuse.
6. **Zero Ghost Fields**: Every `create` enforces `hasAll` + `hasOnly`; every `update` enforces `affectedKeys().hasOnly(...)` inside named action branches wrapped by `isValid*()`.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-User Read (`profile`)**: User B tries `get(/users/userA/private/profile)`.
2. **Cross-User Write (`studyState`)**: User B tries `set(/users/userA/studyState/main, { uid: 'userA', ... })`.
3. **UID Spoofing on Create (`mistakes`)**: User A tries to create `/users/userA/mistakes/m1` with `uid: 'userB'`.
4. **Unverified Email Write**: User A with `email_verified: false` tries to create `/users/userA/studyState/main`.
5. **Ghost Field Injection (Shadow Update)**: User A tries to add `isAdmin: true` in `studyState/main` or `mistakes/m1`.
6. **ID Poisoning**: User A tries to create `/users/userA/mistakes/bad$id/with/slash` or a 200-char ID.
7. **Arbitrary Sub-Document Proliferation**: User A tries to create `/users/userA/studyState/extraDoc`.
8. **Immutable `createdAt` Tampering**: User A tries to update `createdAt` on an existing `studyState/main`.
9. **Client Timestamp Forgery**: User A creates a `mockTests/m1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
10. **Oversized String Payload (Denial of Wallet)**: User A submits `wrongSentence` with 5,000 characters (> 600 limit).
11. **Invalid Enum / Value Poisoning**: User A updates `mockTests/m1` setting `score: 999` (`> maxMarks`) or `subjectId: 'invalid'`.
12. **Unbounded Array / Invalid Element**: User A creates `mockTests/m1` with 35 items in `lostMarks` (> 30 limit) or `lostMarks: ["bad"]`.
