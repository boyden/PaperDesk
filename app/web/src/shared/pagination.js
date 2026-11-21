// QA A06: one page shows only the total. The page-size choice stays while a smaller size would split the list again,
// so whoever picked 100 per page can always go back (PD-LIB-009). Shared by the library table and all-notes.
export function paginationParts(total,pages,sizes){
  return {pager:pages>1,size:pages>1||total>Math.min(...sizes)};
}
