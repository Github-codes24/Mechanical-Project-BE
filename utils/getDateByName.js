const getDateByName = (date) => {
  // Convert to Indian timezone
  const indianDate = new Date(date.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (indianDate.toDateString() === today.toDateString()) {
    // in format Today 09:00 AM 
    return `Today ${indianDate.toLocaleTimeString('en-US', { 
      hour: '2-digit', 
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    })}`;
  } else if (indianDate.toDateString() === yesterday.toDateString()) {
    // in format Yesterday 09:00 AM
    return `Yesterday ${indianDate.toLocaleTimeString('en-US', { 
      hour: '2-digit', 
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata'
    })}`;
  } else {
    // in format X days ago 09:00 AM
    const timeDiff = Math.abs(today - indianDate);
    const daysDiff = Math.floor(timeDiff / (1000 * 60 * 60 * 24));
    if (daysDiff === 2) {
      return `2 days ago ${indianDate.toLocaleTimeString('en-US', { 
        hour: '2-digit', 
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata'
      })}`;
    } else {
      return `${daysDiff} days ago ${indianDate.toLocaleTimeString('en-US', { 
        hour: '2-digit', 
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata'
      })}`;
    }
  }
}

module.exports = getDateByName;
 