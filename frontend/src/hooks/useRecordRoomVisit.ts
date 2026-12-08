import { useEffect } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { recordRoomVisit } from '../lib/recentRooms';

/** Notes every Room page opened, for the home page's order (ticket 85 Decision 5). */
export function useRecordRoomVisit(): void {
  const { pathname } = useLocation();
  const roomId = matchPath('/rooms/:roomId/*', pathname)?.params.roomId;
  useEffect(() => {
    if (roomId) recordRoomVisit(roomId);
  }, [roomId]);
}
