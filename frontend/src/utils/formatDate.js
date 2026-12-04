/**
 * Định dạng ngày kiểu Việt Nam: 'YYYY-MM-DD' (hoặc chuỗi ISO) -> 'DD/MM/YYYY'.
 * Giá trị gửi lên / lưu trong DB vẫn giữ 'YYYY-MM-DD', chỉ đổi cách HIỂN THỊ.
 */
export function formatDateVN(value) {
  if (!value) return '';
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(value);
}
