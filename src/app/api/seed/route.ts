import { NextRequest, NextResponse } from "next/server";
import { adminDb, isAdminConfigured } from "@/lib/firebase-admin";
import { mockUsers, mockCars, mockPosts, mockEvents, mockComments, mockConversations, mockDirectMessages, mockNotifications } from "@/lib/mock-data";
import { Timestamp } from "firebase-admin/firestore";

function toTimestamp(date: Date): Timestamp {
  return Timestamp.fromDate(date);
}

export async function POST(request: NextRequest) {
  // Block in production - seed endpoint is for development only
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Seed endpoint is disabled in production." },
      { status: 403 }
    );
  }

  if (!isAdminConfigured || !adminDb) {
    return NextResponse.json(
      { error: "Firebase Admin is not configured. Add FIREBASE_ADMIN_* env vars." },
      { status: 500 }
    );
  }

  try {
    const batch = adminDb.batch();

    // Seed users
    for (const user of mockUsers) {
      const ref = adminDb.collection("users").doc(user.uid);
      batch.set(ref, {
        displayName: user.displayName,
        email: user.email,
        photoURL: user.photoURL,
        bio: user.bio || "",
        location: user.location || "",
        joinedAt: toTimestamp(user.joinedAt),
        carsCount: user.carsCount,
        followersCount: user.followersCount,
        followingCount: user.followingCount,
      });
    }

    await batch.commit();

    // Seed cars (separate batch due to size)
    const carBatch = adminDb.batch();
    for (const car of mockCars) {
      const ref = adminDb.collection("cars").doc(car.id);
      carBatch.set(ref, {
        ownerId: car.ownerId,
        ownerName: car.ownerName,
        ownerPhoto: car.ownerPhoto,
        make: car.make,
        model: car.model,
        year: car.year,
        color: car.color,
        description: car.description,
        images: car.images,
        specs: car.specs || {},
        mods: car.mods || [],
        likesCount: car.likes,
        createdAt: toTimestamp(car.createdAt),
      });
    }
    await carBatch.commit();

    // Seed posts
    const postBatch = adminDb.batch();
    for (const post of mockPosts) {
      const ref = adminDb.collection("posts").doc(post.id);
      postBatch.set(ref, {
        authorId: post.authorId,
        authorName: post.authorName,
        authorPhoto: post.authorPhoto,
        content: post.content,
        images: post.images,
        carTag: post.carTag || null,
        likesCount: post.likes,
        commentsCount: post.comments,
        createdAt: toTimestamp(post.createdAt),
      });
    }
    await postBatch.commit();

    // Seed comments
    for (const [postId, comments] of Object.entries(mockComments)) {
      const commentBatch = adminDb.batch();
      for (const comment of comments) {
        const ref = adminDb.collection("posts").doc(postId).collection("comments").doc(comment.id);
        commentBatch.set(ref, {
          authorId: comment.authorId,
          authorName: comment.authorName,
          authorPhoto: comment.authorPhoto,
          content: comment.content,
          likesCount: comment.likes,
          createdAt: toTimestamp(comment.createdAt),
        });
      }
      await commentBatch.commit();
    }

    // Seed events
    const eventBatch = adminDb.batch();
    for (const event of mockEvents) {
      const ref = adminDb.collection("events").doc(event.id);
      eventBatch.set(ref, {
        title: event.title,
        description: event.description,
        image: event.image,
        date: toTimestamp(event.date),
        endDate: event.endDate ? toTimestamp(event.endDate) : null,
        location: event.location,
        address: event.address,
        coordinates: event.coordinates || null,
        organizer: event.organizer,
        attendeesCount: event.attendees,
        maxAttendees: event.maxAttendees || null,
        category: event.category,
        tags: event.tags,
      });
    }
    await eventBatch.commit();

    // Seed conversations
    for (const conv of mockConversations) {
      await adminDb.collection("conversations").doc(conv.id).set({
        participants: ["1", conv.participantId],
        participantNames: { "1": "Alex Rivera", [conv.participantId]: conv.participantName },
        participantPhotos: {
          "1": "https://api.dicebear.com/9.x/avataaars/svg?seed=Alex",
          [conv.participantId]: conv.participantPhoto,
        },
        lastMessage: conv.lastMessage,
        lastMessageTime: toTimestamp(conv.lastMessageTime),
        unreadCounts: { "1": conv.unread, [conv.participantId]: 0 },
      });

      const msgs = mockDirectMessages[conv.id] || [];
      const msgBatch = adminDb.batch();
      for (const msg of msgs) {
        const ref = adminDb.collection("conversations").doc(conv.id).collection("messages").doc(msg.id);
        msgBatch.set(ref, {
          senderId: msg.senderId,
          content: msg.content,
          timestamp: toTimestamp(msg.timestamp),
        });
      }
      await msgBatch.commit();
    }

    // Seed notifications (for user "1")
    const notifBatch = adminDb.batch();
    for (const notif of mockNotifications) {
      const ref = adminDb.collection("notifications").doc(notif.id);
      notifBatch.set(ref, {
        userId: "1",
        type: notif.type,
        actorName: notif.actorName,
        actorPhoto: notif.actorPhoto,
        actorId: notif.actorId,
        message: notif.message,
        targetUrl: notif.targetUrl,
        read: notif.read,
        createdAt: toTimestamp(notif.createdAt),
      });
    }
    await notifBatch.commit();

    return NextResponse.json({
      success: true,
      message: "Database seeded successfully",
      counts: {
        users: mockUsers.length,
        cars: mockCars.length,
        posts: mockPosts.length,
        events: mockEvents.length,
        conversations: mockConversations.length,
        notifications: mockNotifications.length,
      },
    });
  } catch (error) {
    console.error("Seed error:", error);
    return NextResponse.json(
      { error: "Failed to seed database" },
      { status: 500 }
    );
  }
}
