"use client";

import { useParams } from "next/navigation";
import { FocusedCommentThread } from "@/components/comments/CommentThread";
import { useCarComments } from "@/hooks/useCarComments";
import { useCars } from "@/hooks/useCars";

export default function CarThreadPage() {
  const { id: carId, commentId } = useParams<{ id: string; commentId: string }>();
  const { cars } = useCars();
  const car = cars.find((c) => c.id === carId);
  const carOwner = car
    ? { id: car.ownerId, name: car.ownerName, photo: car.ownerPhoto }
    : undefined;
  const { comments, loading, postComment } = useCarComments(carId, carOwner);

  return (
    <FocusedCommentThread section="garage" itemId={carId} focusedId={commentId}
      comments={comments} loading={loading} postComment={postComment} />
  );
}
