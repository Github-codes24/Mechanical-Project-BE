const getDateByName = (date) => {
  // Parse the UTC date string
  const utcDate = new Date(date);
  
  // Get current UTC time
  const utcNow = new Date();
  
  // Convert to IST (UTC+5:30)
  const istDate = new Date(utcDate.getTime());
  const istNow = new Date(utcNow.getTime());
  
  // Create yesterday's date in IST
  const istYesterday = new Date(istNow);
  istYesterday.setDate(istNow.getDate() - 1);

  // Format time in IST
  const formatTime = (date) => {
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    });
  };

  if (istDate.toDateString() === istNow.toDateString()) {
    return `Today ${formatTime(istDate)}`;
  } else if (istDate.toDateString() === istYesterday.toDateString()) {
    return `Yesterday ${formatTime(istDate)}`;
  } else {
    const timeDiff = Math.abs(istNow - istDate);
    const daysDiff = Math.floor(timeDiff / (1000 * 60 * 60 * 24));
    if (daysDiff === 2) {
      return `2 days ago ${formatTime(istDate)}`;
    } else {
      return `${daysDiff} days ago ${formatTime(istDate)}`;
    }
  }
}

module.exports = getDateByName;
 