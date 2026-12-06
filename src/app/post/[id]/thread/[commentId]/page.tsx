"use client";

import { useParams } from "next/navigation";
import { FocusedCommentThread } from "@/components/comments/CommentThread";
import { useComments } from "@/hooks/useComments";
import { usePosts } from "@/hooks/usePosts";

export default function PostThreadPage() {
  const { id: postId, commentId } = useParams<{ id: string; commentId: string }>();
  const { posts } = usePosts();
  const post = posts.find((p) => p.id === postId);
  const postAuthor = post
    ? { id: post.authorId, name: post.authorName, photo: post.authorPhoto }
    : undefined;
  const { comments, loading, postComment } = useComments(postId, postAuthor);

  return (
    <FocusedCommentThread section="post" itemId={postId} focusedId={commentId}
      comments={comments} loading={loading} postComment={postComment} />
  );
}
