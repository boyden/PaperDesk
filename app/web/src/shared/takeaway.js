export const TAKEAWAY_LIMIT=1000;
export const takeawayLength=value=>Array.from(String(value??'')).length;
export const takeawayValid=value=>takeawayLength(value)<=TAKEAWAY_LIMIT;
export const takeawayFirstLine=value=>String(value??'').split(/\r?\n/,1)[0];
