import type { ActivityType } from '../../common/activity-types';

export interface FeedAuthor {
  id: string;
  alias: string;
  avatarUrl: string | null;
  bio: string | null;
}

export interface FeedActivity {
  id: string;
  sportType: ActivityType;
  startTime: Date;
  endTime: Date;
  durationSeconds: number;
  distanceMeters: number;
  averagePace: number | null;
  calories: number | null;
  routeGeoJson: string | null;
}

export interface FeedRow {
  post: {
    id: string;
    userId: string;
    runId: string | null;
    clubId: string | null;
    content: string | null;
    imageUrls: string[];
    videoUrls: string[];
    createdAt: Date;
    updatedAt: Date;
  };
  author: FeedAuthor;
  club: {
    id: string;
    name: string;
    logoUrl: string | null;
  } | null;
  activity: FeedActivity | null;
}
