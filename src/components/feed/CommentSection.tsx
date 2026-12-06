"use client";

import { Activity } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { CommentThread } from "@/components/comments/CommentThread";
import { useComments } from "@/hooks/useComments";

interface CommentSectionProps {
  postId: string;
  commentCount: number;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onCommentAdded?: () => void;
  postAuthor?: {
    id: string;
    name: string;
    photo: string;
  };
}

export function CommentSection({ postId, commentCount, expanded, onExpandedChange, onCommentAdded, postAuthor }: CommentSectionProps) {
  const { comments, loading, postComment } = useComments(postId, postAuthor, { enabled: expanded });
  const displayCount = expanded && !loading ? comments.length || commentCount : commentCount;

  return (
    <div className="border-t border-border">
      <button
        onClick={() => onExpandedChange(!expanded)}
        aria-expanded={expanded}
        className="flex items-center gap-1.5 w-full px-4 py-2.5 text-[12px] font-medium text-text-muted hover:text-text-secondary transition-colors"
      >
        {expanded ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        {displayCount > 0
          ? `${displayCount} comment${displayCount !== 1 ? "s" : ""}`
          : "Add a comment"}
      </button>
      <Activity mode={expanded ? "visible" : "hidden"}>
        <div className="px-4 pb-4 animate-fade-in">
          <CommentThread section="post" itemId={postId} comments={comments} loading={loading}
            postComment={async (text, parentId, parentName) => {
              await postComment(text, parentId, parentName);
              onCommentAdded?.();
            }}
          />
        </div>
      </Activity>
    </div>
  );
}
