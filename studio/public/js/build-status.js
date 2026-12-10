export function previousVideoNotice(project, target, running) {
  const output = target?.output;
  if (!output) return '';
  if (running && ['produce', 'resume'].includes(project.job?.kind)) {
    return 'กำลังสร้างวิดีโอใหม่ — วิดีโอที่แสดงอยู่นี้เป็นรอบเก่า';
  }
  const latest = (project.history || [])
    .filter(job => ['produce', 'resume'].includes(job.kind) &&
      (!project.type?.startsWith('series') || job.episodeId === target?.id))
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
  if (latest?.status !== 'failed' || latest.id === output.job) return '';
  const quotaFailed = (latest.log || [])
    .some(line => /(?:image.generator|เครื่องมือสร้างภาพ).*(?:429|RESOURCE_EXHAUSTED|โควต้า)/i.test(line));
  return quotaFailed
    ? 'รอบใหม่สร้างภาพไม่สำเร็จเพราะโควต้า Image Generator เต็ม — วิดีโอที่แสดงอยู่นี้เป็นรอบเก่า กดทำต่อจากจุดที่ค้างหลังโควต้ารีเซ็ต'
    : 'รอบใหม่ไม่สำเร็จ: ' + (latest.error || 'ไม่สามารถสร้างภาพได้') + ' — วิดีโอที่แสดงอยู่นี้เป็นรอบเก่า';
}
