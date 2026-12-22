import { ClientSession, Model, Types } from 'mongoose';
import { PlaySubscriptionDocument } from '../schemas/play-subscription.schema';

/**
 * Giữ lượt quà VIP hằng ngày trên gói đang cấp VIP cho tài khoản (cùng cách chọn với
 * `recomputeUserVipFields`), để chuyển purchaseToken sang tài khoản khác không nhận thêm được.
 * Gọi trong transaction, ngay trước khi cộng quà. VIP không đến từ gói nào thì chỉ còn giới hạn
 * theo tài khoản và thiết bị.
 */
export async function claimVipDailyOnSubscription(
  playSubscriptionModel: Model<PlaySubscriptionDocument>,
  userId: Types.ObjectId,
  rewardDay: string,
  session: ClientSession,
): Promise<boolean> {
  const backing = await playSubscriptionModel
    .findOne({ userId, supersededBy: null })
    .sort({ expiresAt: -1 })
    .select('_id')
    .session(session)
    .lean();
  if (!backing) return true;

  const claim = await playSubscriptionModel.updateOne(
    { _id: backing._id, vipDailyDay: { $ne: rewardDay } },
    { $set: { vipDailyDay: rewardDay } },
    { session },
  );
  return claim.modifiedCount === 1;
}
