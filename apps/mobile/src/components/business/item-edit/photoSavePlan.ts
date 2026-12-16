/** What Save must send for the photos draft. Pure, so it is unit tested. */
export function planPhotoSave(params: {
  currentCoverId: string | null;
  nextCoverId: string | null;
  deleteIds: string[];
}): { setCoverId: string | null; deleteIds: string[] } {
  const deleteIds = [...new Set(params.deleteIds)];
  const next = params.nextCoverId && !deleteIds.includes(params.nextCoverId) ? params.nextCoverId : null;
  return {
    setCoverId: next && next !== params.currentCoverId ? next : null,
    deleteIds,
  };
}
