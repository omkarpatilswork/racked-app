import Avatar from "@/components/Avatar";
import CoachTag from "@/components/CoachTag";

const MEDALS = ["🥇", "🥈", "🥉"];

export default function LbRow({
  rank,
  name,
  avatarUrl,
  best,
  isMe,
  coach,
}: {
  rank: number;
  name: string;
  avatarUrl?: string | null;
  best: string;
  isMe?: boolean;
  coach?: string | null; // 0020: gold COACH badge + ring
}) {
  return (
    <div className={`lb-row${isMe ? " me" : ""}${coach ? " coach" : ""}`}>
      <div className="rank" aria-label={`Rank ${rank}`}>
        {rank <= 3 ? MEDALS[rank - 1] : rank}
      </div>
      <Avatar name={name} url={avatarUrl} />
      <div className="name">
        {isMe ? "You" : name}
        <CoachTag slug={coach} name={name} />
      </div>
      <div className="best num">{best}</div>
    </div>
  );
}
