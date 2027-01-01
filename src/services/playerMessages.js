export const PLAYER_ORIGIN = 'https://www.youtube-nocookie.com';

export function isActivePlayer(event, frame) {
  return !!frame?.contentWindow && event.origin === PLAYER_ORIGIN &&
    event.source === frame.contentWindow;
}
