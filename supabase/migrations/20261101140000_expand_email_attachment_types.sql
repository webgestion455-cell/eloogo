update storage.buckets
set public = false,
    file_size_limit = 15728640,
    allowed_mime_types = array[
      'image/png','image/jpeg','image/gif','image/webp','image/avif',
      'application/pdf','application/msword','application/octet-stream',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-excel','application/vnd.ms-powerpoint',
      'application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet',
      'application/vnd.oasis.opendocument.presentation',
      'application/zip','application/rtf','application/json','application/xml',
      'application/x-7z-compressed','application/x-rar-compressed','application/gzip','application/x-tar',
      'text/plain','text/csv','audio/mpeg','audio/mp4','audio/wav','audio/ogg','video/mp4','video/webm'
    ]
where id = 'email-attachments';
