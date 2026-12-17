// DS-p43-settings: what the page decides from the data, without the DOM.

// Emails go only for the courses where one is a student (D-028): someone who is
// staff in every course of theirs gets the explanation instead of the form.
export const onlyStaff = (courses) => courses.length > 0 && courses.every((course) => course.role !== 'student');
